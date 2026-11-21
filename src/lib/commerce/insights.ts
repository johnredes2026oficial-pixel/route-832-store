import { warehouseCost } from "./calc.ts";
import { BizError } from "./errors.ts";
import { formatBRL, formatDateBR, formatPct } from "./money.ts";
import { rollupMap } from "./ops.ts";
import type { Q } from "./query.ts";
import { num, text } from "./rows.ts";

function spanDays(from: string, to: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime()) || from > to) {
    throw new BizError("Período inválido");
  }
  while (cur <= end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, "0");
    const d = String(cur.getDate()).padStart(2, "0");
    out.push(`${y}-${m}-${d}`);
    if (out.length > 400) throw new BizError("O período máximo é de 400 dias");
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function add(map: Map<string, number>, key: string, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}

export async function getSettings(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(`select name, city from stores where id=$1`, [storeId]);
  return { name: text(rows[0]?.name) || "ROUTE 832 STORE", city: text(rows[0]?.city) };
}

export async function updateSettings(q: Q, storeId: string, name: string, city: string) {
  await q(`update stores set name=$2, city=$3 where id=$1`, [storeId, name.trim(), city.trim()]);
  return { ok: true };
}

export async function listAudit(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(
    `select action, entity, detail, created_at from audit_log where store_id=$1 order by created_at desc limit 40`,
    [storeId],
  );
  return rows.map((r) => ({
    action: text(r.action),
    entity: text(r.entity),
    detail: text(r.detail),
    at: text(r.created_at),
  }));
}

export async function dashboard(q: Q, storeId: string, from: string, to: string) {
  const days = spanDays(from, to);
  const rolls = await rollupMap(q, storeId);
  const products = await q<Record<string, unknown>>(
    `select id, name, sku, sale_price_cents, min_stock, archived from products where store_id=$1`,
    [storeId],
  );
  let unitsAvailable = 0;
  let unitsReserved = 0;
  let unitsTransit = 0;
  let unitsUnchecked = 0;
  let unitsDefective = 0;
  let investment = 0;
  let stockCost = 0;
  let potential = 0;
  let activeProducts = 0;
  const lowStock: { id: string; name: string; sku: string; onHand: number; minStock: number }[] = [];
  for (const p of products) {
    if (p.archived !== true) activeProducts += 1;
    const roll = rolls.get(text(p.id));
    if (!roll) {
      if (p.archived !== true && num(p.min_stock) > 0) {
        lowStock.push({ id: text(p.id), name: text(p.name), sku: text(p.sku), onHand: 0, minStock: num(p.min_stock) });
      }
      continue;
    }
    unitsAvailable += roll.available;
    unitsReserved += roll.reserved;
    unitsTransit += roll.transit;
    unitsUnchecked += roll.unchecked;
    unitsDefective += roll.defective;
    investment += roll.invested;
    stockCost += warehouseCost(roll.remainingCost, roll.bearing, roll.warehouse);
    if (p.archived !== true) potential += (roll.available + roll.reserved) * num(p.sale_price_cents);
    const onHand = roll.available + roll.reserved;
    if (p.archived !== true && num(p.min_stock) > 0 && onHand <= num(p.min_stock)) {
      lowStock.push({ id: text(p.id), name: text(p.name), sku: text(p.sku), onHand, minStock: num(p.min_stock) });
    }
  }
  lowStock.sort((a, b) => a.onHand - b.onHand);

  const saleRows = await q<Record<string, unknown>>(
    `select s.sold_at::text as day, sum(si.net_revenue_cents) revenue, sum(si.cogs_cents) cogs
     from sale_items si join sales s on s.id=si.sale_id
     where s.store_id=$1 and s.status='confirmed' and s.sold_at between $2::date and $3::date
     group by s.sold_at`,
    [storeId, from, to],
  );
  const feeRows = await q<Record<string, unknown>>(
    `select sold_at::text as day, sum(fees_cents) fees, sum(delivery_cents) delivery
     from sales where store_id=$1 and status='confirmed' and sold_at between $2::date and $3::date
     group by sold_at`,
    [storeId, from, to],
  );
  const retRows = await q<Record<string, unknown>>(
    `select returned_at::text as day, sum(revenue_cents) revenue, sum(cogs_cents) cogs
     from sale_returns where store_id=$1 and returned_at between $2::date and $3::date
     group by returned_at`,
    [storeId, from, to],
  );
  const expRows = await q<Record<string, unknown>>(
    `select spent_at::text as day, sum(amount_cents) amount
     from expenses where store_id=$1 and spent_at between $2::date and $3::date group by spent_at`,
    [storeId, from, to],
  );
  const buyRows = await q<Record<string, unknown>>(
    `select pu.purchased_at::text as day, sum(i.landed_total_cents) total
     from purchase_items i join purchases pu on pu.id=i.purchase_id
     where i.store_id=$1 and i.qty_cancelled=0 and i.qty_planned=0
       and pu.purchased_at between $2::date and $3::date
     group by pu.purchased_at`,
    [storeId, from, to],
  );
  const cashRows = await q<Record<string, unknown>>(
    `select
       coalesce(sum(case when direction='in' then amount_cents else 0 end),0) inn,
       coalesce(sum(case when direction='out' then amount_cents else 0 end),0) outt
     from payments where store_id=$1 and paid_at between $2::date and $3::date`,
    [storeId, from, to],
  );

  let revenue = 0;
  let cogs = 0;
  let fees = 0;
  let delivery = 0;
  let expenses = 0;
  let purchase = 0;
  const revMap = new Map<string, number>();
  const profitMap = new Map<string, number>();
  const buyMap = new Map<string, number>();
  const dayKey = (d: unknown) => text(d).slice(0, 10);
  for (const r of saleRows) {
    revenue += num(r.revenue);
    cogs += num(r.cogs);
    add(revMap, dayKey(r.day), num(r.revenue));
    add(profitMap, dayKey(r.day), num(r.revenue) - num(r.cogs));
  }
  for (const r of retRows) {
    revenue -= num(r.revenue);
    cogs -= num(r.cogs);
    add(revMap, dayKey(r.day), -num(r.revenue));
    add(profitMap, dayKey(r.day), -num(r.revenue) + num(r.cogs));
  }
  for (const r of feeRows) {
    fees += num(r.fees);
    delivery += num(r.delivery);
    add(profitMap, dayKey(r.day), -(num(r.fees) + num(r.delivery)));
  }
  for (const r of expRows) {
    expenses += num(r.amount);
    add(profitMap, dayKey(r.day), -num(r.amount));
  }
  for (const r of buyRows) {
    purchase += num(r.total);
    add(buyMap, dayKey(r.day), num(r.total));
  }

  const monthly = days.length > 45;
  const buckets = new Map<string, { revenue: number; profit: number; purchase: number }>();
  for (const day of days) {
    const key = monthly ? day.slice(0, 7) : day;
    const b = buckets.get(key) ?? { revenue: 0, profit: 0, purchase: 0 };
    b.revenue += revMap.get(day) ?? 0;
    b.profit += profitMap.get(day) ?? 0;
    b.purchase += buyMap.get(day) ?? 0;
    buckets.set(key, b);
  }
  const series = [...buckets.entries()].map(([key, b]) => ({
    label: monthly ? `${key.slice(5, 7)}/${key.slice(0, 4)}` : `${key.slice(8, 10)}/${key.slice(5, 7)}`,
    revenueCents: b.revenue,
    profitCents: b.profit,
    purchaseCents: b.purchase,
  }));

  const sold = await q<Record<string, unknown>>(
    `select p.name, sum(si.quantity) qty, sum(si.net_revenue_cents) revenue, sum(si.cogs_cents) cogs
     from sale_items si
     join sales s on s.id=si.sale_id and s.status='confirmed'
     join products p on p.id=si.product_id
     where si.store_id=$1 and s.sold_at between $2::date and $3::date
     group by p.id, p.name`,
    [storeId, from, to],
  );
  const returned = await q<Record<string, unknown>>(
    `select p.name, sum(sr.quantity) qty, sum(sr.revenue_cents) revenue, sum(sr.cogs_cents) cogs
     from sale_returns sr
     join sale_items si on si.id=sr.sale_item_id
     join products p on p.id=si.product_id
     where sr.store_id=$1 and sr.returned_at between $2::date and $3::date
     group by p.id, p.name`,
    [storeId, from, to],
  );
  const byName = new Map<string, { qty: number; revenue: number; cogs: number }>();
  for (const r of sold) {
    byName.set(text(r.name), { qty: num(r.qty), revenue: num(r.revenue), cogs: num(r.cogs) });
  }
  for (const r of returned) {
    const cur = byName.get(text(r.name)) ?? { qty: 0, revenue: 0, cogs: 0 };
    cur.qty -= num(r.qty);
    cur.revenue -= num(r.revenue);
    cur.cogs -= num(r.cogs);
    byName.set(text(r.name), cur);
  }
  const ranked = [...byName.entries()].map(([name, v]) => ({
    name,
    qty: v.qty,
    revenueCents: v.revenue,
    profitCents: v.revenue - v.cogs,
    marginPct: v.revenue > 0 ? ((v.revenue - v.cogs) / v.revenue) * 100 : 0,
  }));
  const topSold = ranked.filter((r) => r.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 5)
    .map(({ name, qty, revenueCents }) => ({ name, qty, revenueCents }));
  const topMargin = ranked.filter((r) => r.revenueCents > 0).sort((a, b) => b.marginPct - a.marginPct).slice(0, 5)
    .map(({ name, marginPct, profitCents }) => ({ name, marginPct, profitCents }));

  const gross = revenue - cogs;
  return {
    from,
    to,
    snapshot: {
      products: activeProducts,
      unitsAvailable,
      unitsReserved,
      unitsTransit,
      unitsUnchecked,
      unitsDefective,
      stockCostCents: stockCost,
      potentialCents: potential,
      investmentCents: investment,
      lowStock: lowStock.slice(0, 8),
    },
    period: {
      revenueCents: revenue,
      cogsCents: cogs,
      grossCents: gross,
      feesCents: fees,
      deliveryCents: delivery,
      expensesCents: expenses,
      netCents: gross - fees - delivery - expenses,
      cashInCents: num(cashRows[0]?.inn),
      cashOutCents: num(cashRows[0]?.outt),
      purchaseCents: purchase,
    },
    series,
    topSold,
    topMargin,
  };
}

export type Report = { title: string; columns: string[]; rows: string[][] };

export async function buildReport(q: Q, storeId: string, kind: string, from: string, to: string): Promise<Report> {
  spanDays(from, to);
  if (kind === "estoque") {
    const data = await stockLines(q, storeId);
    return {
      title: "Estoque atual",
      columns: ["SKU", "Produto", "Disponível", "Reservado", "Trânsito", "Conferir", "Defeito", "Custo médio", "Preço"],
      rows: data.map((p) => [p.sku, p.name, String(p.available), String(p.reserved), String(p.transit), String(p.unchecked), String(p.defective), p.avg, p.price]),
    };
  }
  if (kind === "transito") {
    const rows = await q<Record<string, unknown>>(
      `select p.sku, p.name, pu.number, i.qty_transit, i.qty_unchecked, pu.expected_at::text as expected_at
       from purchase_items i
       join products p on p.id=i.product_id
       join purchases pu on pu.id=i.purchase_id
       where i.store_id=$1 and (i.qty_transit>0 or i.qty_unchecked>0)
       order by p.name`,
      [storeId],
    );
    return {
      title: "Aguardando entrega ou conferência (posição atual)",
      columns: ["SKU", "Produto", "Compra", "Em trânsito", "A conferir", "Previsão"],
      rows: rows.map((r) => [text(r.sku), text(r.name), text(r.number), String(num(r.qty_transit)), String(num(r.qty_unchecked)), r.expected_at ? formatDateBR(text(r.expected_at)) : ""]),
    };
  }
  if (kind === "comprados" || kind === "compras" || kind === "investimento") {
    const rows = await q<Record<string, unknown>>(
      `select pu.number, pu.purchased_at::text as purchased_at, pu.status, coalesce(su.name,'') supplier,
         p.sku, p.name, i.qty_original, i.unit_cost_cents, i.landed_total_cents, i.qty_planned
       from purchase_items i
       join purchases pu on pu.id=i.purchase_id
       join products p on p.id=i.product_id
       left join suppliers su on su.id=pu.supplier_id
       where i.store_id=$1 and pu.purchased_at between $2::date and $3::date and pu.status<>'cancelled'
       order by pu.purchased_at, pu.number, p.name`,
      [storeId, from, to],
    );
    if (kind === "compras" || kind === "investimento") {
      const grouped = new Map<string, { date: string; status: string; supplier: string; total: number; planned: number }>();
      for (const r of rows) {
        const key = text(r.number);
        const cur = grouped.get(key) ?? { date: text(r.purchased_at), status: text(r.status), supplier: text(r.supplier), total: 0, planned: 0 };
        if (num(r.qty_planned) === 0) cur.total += num(r.landed_total_cents);
        else cur.planned += num(r.landed_total_cents);
        grouped.set(key, cur);
      }
      const list = [...grouped.entries()].map(([number, g]) => [number, formatDateBR(g.date), g.supplier, g.status, formatBRL(g.total), formatBRL(g.planned)]);
      const invested = [...grouped.values()].reduce((a, g) => a + g.total, 0);
      list.push(["Total comprometido", "", "", "", formatBRL(invested), ""]);
      return {
        title: kind === "investimento" ? "Investimento em compras no período" : "Compras no período",
        columns: ["Compra", "Data", "Fornecedor", "Status", "Investido", "Ainda planejado"],
        rows: list,
      };
    }
    return {
      title: "Itens comprados no período",
      columns: ["Compra", "Data", "Fornecedor", "SKU", "Produto", "Qtd", "Custo unit.", "Custo do lote"],
      rows: rows.map((r) => [
        text(r.number), formatDateBR(text(r.purchased_at)), text(r.supplier), text(r.sku), text(r.name),
        String(num(r.qty_original)), formatBRL(num(r.unit_cost_cents)), formatBRL(num(r.landed_total_cents)),
      ]),
    };
  }
  if (kind === "vendidos" || kind === "vendas") {
    const rows = await q<Record<string, unknown>>(
      `select s.number, s.sold_at::text as sold_at, s.customer_name, s.status, p.sku, p.name,
         si.quantity, si.net_revenue_cents, si.cogs_cents, s.fees_cents, s.delivery_cents
       from sale_items si
       join sales s on s.id=si.sale_id
       join products p on p.id=si.product_id
       where si.store_id=$1 and s.sold_at between $2::date and $3::date
       order by s.sold_at, s.number`,
      [storeId, from, to],
    );
    return {
      title: "Vendas no período",
      columns: ["Pedido", "Data", "Cliente", "Status", "SKU", "Produto", "Qtd", "Receita", "CMV", "Lucro"],
      rows: rows.map((r) => {
        const revenue = num(r.net_revenue_cents);
        const cogs = num(r.cogs_cents);
        return [
          text(r.number), formatDateBR(text(r.sold_at)), text(r.customer_name), text(r.status), text(r.sku), text(r.name),
          String(num(r.quantity)), formatBRL(revenue), formatBRL(cogs), formatBRL(revenue - cogs),
        ];
      }),
    };
  }
  if (kind === "lucro" || kind === "mais_vendidos") {
    const sold = await q<Record<string, unknown>>(
      `select p.name, sum(si.quantity) qty, sum(si.net_revenue_cents) revenue, sum(si.cogs_cents) cogs
       from sale_items si join sales s on s.id=si.sale_id and s.status='confirmed' join products p on p.id=si.product_id
       where si.store_id=$1 and s.sold_at between $2::date and $3::date group by p.id, p.name`,
      [storeId, from, to],
    );
    const returned = await q<Record<string, unknown>>(
      `select p.name, sum(sr.quantity) qty, sum(sr.revenue_cents) revenue, sum(sr.cogs_cents) cogs
       from sale_returns sr join sale_items si on si.id=sr.sale_item_id join products p on p.id=si.product_id
       where sr.store_id=$1 and sr.returned_at between $2::date and $3::date group by p.id, p.name`,
      [storeId, from, to],
    );
    const map = new Map<string, { qty: number; revenue: number; cogs: number }>();
    for (const r of sold) map.set(text(r.name), { qty: num(r.qty), revenue: num(r.revenue), cogs: num(r.cogs) });
    for (const r of returned) {
      const cur = map.get(text(r.name)) ?? { qty: 0, revenue: 0, cogs: 0 };
      cur.qty -= num(r.qty);
      cur.revenue -= num(r.revenue);
      cur.cogs -= num(r.cogs);
      map.set(text(r.name), cur);
    }
    let list = [...map.entries()].map(([name, v]) => ({ name, ...v, profit: v.revenue - v.cogs, margin: v.revenue > 0 ? ((v.revenue - v.cogs) / v.revenue) * 100 : 0 }));
    list = kind === "mais_vendidos" ? list.sort((a, b) => b.qty - a.qty) : list.sort((a, b) => b.profit - a.profit);
    return {
      title: kind === "mais_vendidos" ? "Produtos mais vendidos" : "Lucro por produto",
      columns: ["Produto", "Qtd líquida", "Receita", "CMV", "Lucro", "Margem"],
      rows: list.map((r) => [r.name, String(r.qty), formatBRL(r.revenue), formatBRL(r.cogs), formatBRL(r.profit), formatPct(r.margin)]),
    };
  }
  if (kind === "sem_movimento") {
    const rows = await q<Record<string, unknown>>(
      `select sku, name from products p
       where store_id=$1 and archived=false
         and not exists (
           select 1 from stock_movements m where m.product_id=p.id and m.occurred_on between $2::date and $3::date
         )
       order by name`,
      [storeId, from, to],
    );
    return {
      title: "Produtos sem movimentação no período",
      columns: ["SKU", "Produto"],
      rows: rows.map((r) => [text(r.sku), text(r.name)]),
    };
  }
  if (kind === "despesas") {
    const rows = await q<Record<string, unknown>>(
      `select spent_at::text as spent_at, category, description, amount_cents
       from expenses where store_id=$1 and spent_at between $2::date and $3::date order by spent_at`,
      [storeId, from, to],
    );
    const total = rows.reduce((a, r) => a + num(r.amount_cents), 0);
    return {
      title: "Despesas operacionais",
      columns: ["Data", "Categoria", "Descrição", "Valor"],
      rows: [
        ...rows.map((r) => [formatDateBR(text(r.spent_at)), text(r.category), text(r.description), formatBRL(num(r.amount_cents))]),
        ["Total", "", "", formatBRL(total)],
      ],
    };
  }
  throw new BizError("Relatório desconhecido");
}

async function stockLines(q: Q, storeId: string) {
  const { averageUnitCost } = await import("./calc.ts");
  const products = await q<Record<string, unknown>>(
    `select id, sku, name, sale_price_cents from products where store_id=$1 and archived=false order by name`,
    [storeId],
  );
  const rolls = await rollupMap(q, storeId);
  return products.map((p) => {
    const roll = rolls.get(text(p.id));
    const avg = roll ? averageUnitCost(roll.remainingCost, roll.bearing, roll.available + roll.reserved) : null;
    return {
      sku: text(p.sku),
      name: text(p.name),
      available: roll?.available ?? 0,
      reserved: roll?.reserved ?? 0,
      transit: roll?.transit ?? 0,
      unchecked: roll?.unchecked ?? 0,
      defective: roll?.defective ?? 0,
      avg: avg == null ? "" : formatBRL(avg),
      price: formatBRL(num(p.sale_price_cents)),
    };
  });
}


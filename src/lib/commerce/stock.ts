import { allocateByWeight, takeProportional } from "./calc.ts";
import { BizError } from "./errors.ts";
import { audit, bearingOf, createCustomer, lockLot, lockProductLots, move, saveLot } from "./ops.ts";
import type { Q } from "./query.ts";
import { num, text } from "./rows.ts";
import type {
  AddPayment,
  ConvertReservation,
  CreateExpense,
  CreateSale,
  MarkDefective,
  ReserveInput,
  ReturnSale,
} from "./schemas.ts";
import type { z } from "zod";

type SaleIn = z.infer<typeof CreateSale>;
type RetIn = z.infer<typeof ReturnSale>;
type ResIn = z.infer<typeof ReserveInput>;
type ConvIn = z.infer<typeof ConvertReservation>;
type PayIn = z.infer<typeof AddPayment>;
type ExpIn = z.infer<typeof CreateExpense>;
type DefIn = z.infer<typeof MarkDefective>;

const nid = () => crypto.randomUUID();

export type SaleResult = {
  id: string;
  number: string;
  revenueCents: number;
  cogsCents: number;
  grossCents: number;
  feesCents: number;
  deliveryCents: number;
  netCents: number;
  warnings: string[];
  items: { id: string; productId: string; quantity: number; cogsCents: number; revenueCents: number }[];
};

async function productName(q: Q, storeId: string, productId: string) {
  const rows = await q<Record<string, unknown>>(
    `select name, archived, sale_price_cents from products where id=$1 and store_id=$2`,
    [productId, storeId],
  );
  if (!rows[0]) throw new BizError("Produto não encontrado");
  if (rows[0].archived === true) throw new BizError(`"${text(rows[0].name)}" está arquivado`);
  return { name: text(rows[0].name), price: num(rows[0].sale_price_cents) };
}

export async function markDefective(q: Q, storeId: string, userId: string, input: DefIn) {
  const prod = await productName(q, storeId, input.productId);
  const lots = await lockProductLots(q, storeId, input.productId);
  let need = input.quantity;
  const today = new Date();
  const occurred = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  for (const lot of lots) {
    if (need === 0) break;
    const take = Math.min(need, lot.qty_available);
    if (take === 0) continue;
    lot.qty_available -= take;
    lot.qty_defective += take;
    await saveLot(q, storeId, lot);
    await move(q, storeId, input.productId, lot.id, "defective", take, input.reason?.trim() || "Marcado como defeituoso", prod.name, occurred);
    need -= take;
  }
  if (need > 0) throw new BizError(`Estoque disponível insuficiente para "${prod.name}"`);
  await audit(q, storeId, userId, "defeito", "produto", input.productId, String(input.quantity));
  return { ok: true };
}

export async function createReservation(q: Q, storeId: string, userId: string, input: ResIn) {
  const prod = await productName(q, storeId, input.productId);
  const lots = await lockProductLots(q, storeId, input.productId);
  let need = input.quantity;
  const allocs: { lotId: string; quantity: number; productId: string }[] = [];
  for (const lot of lots) {
    if (need === 0) break;
    const take = Math.min(need, lot.qty_available);
    if (take === 0) continue;
    lot.qty_available -= take;
    lot.qty_reserved += take;
    allocs.push({ lotId: lot.id, quantity: take, productId: lot.product_id });
    need -= take;
  }
  if (need > 0) throw new BizError(`Não há ${input.quantity} un. disponíveis de "${prod.name}"`);
  for (const lot of lots) await saveLot(q, storeId, lot);
  const id = nid();
  const occurred = new Date().toISOString().slice(0, 10);
  await q(
    `insert into reservations (id, store_id, product_id, customer_name, quantity, status, notes) values ($1,$2,$3,$4,$5,'active',$6)`,
    [id, storeId, input.productId, input.customerName?.trim() ?? "", input.quantity, input.notes?.trim() ?? ""],
  );
  for (const a of allocs) {
    await q(`insert into reservation_allocs (id, reservation_id, purchase_item_id, quantity) values ($1,$2,$3,$4)`, [
      nid(), id, a.lotId, a.quantity,
    ]);
    await move(q, storeId, input.productId, a.lotId, "reserve", a.quantity, input.customerName?.trim() || "Reserva", id.slice(0, 8), occurred);
  }
  await audit(q, storeId, userId, "reservar", "produto", input.productId, String(input.quantity));
  return { id };
}

export async function listReservations(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(
    `select r.id, r.product_id, r.customer_name, r.quantity, r.status, r.notes, r.created_at, p.name, p.sku, p.sale_price_cents
     from reservations r join products p on p.id=r.product_id
     where r.store_id=$1
     order by case when r.status='active' then 0 else 1 end, r.created_at desc
     limit 100`,
    [storeId],
  );
  return rows.map((r) => ({
    id: text(r.id),
    productId: text(r.product_id),
    productName: text(r.name),
    sku: text(r.sku),
    salePriceCents: num(r.sale_price_cents),
    customerName: text(r.customer_name),
    quantity: num(r.quantity),
    status: text(r.status),
    notes: text(r.notes),
    createdAt: text(r.created_at),
  }));
}

export async function cancelReservation(q: Q, storeId: string, userId: string, id: string) {
  const rows = await q<Record<string, unknown>>(
    `select id, status, product_id, quantity from reservations where id=$1 and store_id=$2 for update`,
    [id, storeId],
  );
  if (!rows[0]) throw new BizError("Reserva não encontrada");
  if (text(rows[0].status) !== "active") throw new BizError("Esta reserva não está ativa");
  const allocs = await q<Record<string, unknown>>(
    `select purchase_item_id, quantity from reservation_allocs where reservation_id=$1`,
    [id],
  );
  const occurred = new Date().toISOString().slice(0, 10);
  for (const a of allocs) {
    const lot = await lockLot(q, storeId, text(a.purchase_item_id));
    const qty = num(a.quantity);
    if (lot.qty_reserved < qty) throw new BizError("Reserva inconsistente com o lote");
    lot.qty_reserved -= qty;
    lot.qty_available += qty;
    await saveLot(q, storeId, lot);
    await move(q, storeId, lot.product_id, lot.id, "unreserve", qty, "Reserva cancelada", id.slice(0, 8), occurred);
  }
  await q(`update reservations set status='cancelled' where id=$1`, [id]);
  await audit(q, storeId, userId, "cancelar_reserva", "reserva", id, "");
  return { ok: true };
}

type Slice = { lotId: string; productId: string; quantity: number; cogs: number; revenue: number };

async function openSale(
  q: Q,
  storeId: string,
  userId: string,
  header: {
    customerId: string | null;
    customerName: string;
    soldAt: string;
    paymentMethod: string;
    discountCents: number;
    feesCents: number;
    deliveryCents: number;
    notes: string;
    payNow: boolean;
    paidCents?: number;
  },
  slices: Slice[],
): Promise<SaleResult> {
  const revenue = slices.reduce((a, s) => a + s.revenue, 0);
  const cogs = slices.reduce((a, s) => a + s.cogs, 0);
  const id = nid();
  const number = await q<{ n: number }>(
    `insert into doc_counters (store_id, kind, n) values ($1,'sale',1)
     on conflict (store_id, kind) do update set n = doc_counters.n + 1 returning n`,
    [storeId],
  );
  const code = `V-${String(num(number[0]?.n)).padStart(4, "0")}`;
  await q(
    `insert into sales (id, store_id, number, customer_id, customer_name, sold_at, payment_method, discount_cents, fees_cents, delivery_cents, notes, status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed')`,
    [
      id, storeId, code, header.customerId, header.customerName, header.soldAt, header.paymentMethod,
      header.discountCents, header.feesCents, header.deliveryCents, header.notes,
    ],
  );
  const items: SaleResult["items"] = [];
  for (const s of slices) {
    const itemId = nid();
    await q(
      `insert into sale_items (id, store_id, sale_id, product_id, purchase_item_id, quantity, unit_price_cents, net_revenue_cents, cogs_cents)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [itemId, storeId, id, s.productId, s.lotId, s.quantity, 0, s.revenue, s.cogs],
    );
    items.push({ id: itemId, productId: s.productId, quantity: s.quantity, cogsCents: s.cogs, revenueCents: s.revenue });
    await move(q, storeId, s.productId, s.lotId, "sale", s.quantity, "Venda confirmada", code, header.soldAt);
  }
  let pay = 0;
  if (header.payNow) pay = header.paidCents && header.paidCents > 0 ? header.paidCents : revenue;
  else pay = header.paidCents ?? 0;
  if (pay > revenue) throw new BizError("O valor recebido é maior que a venda");
  if (pay > 0) {
    await q(
      `insert into payments (id, store_id, sale_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'in',$4,$5,$6,'Recebimento da venda')`,
      [nid(), storeId, id, pay, header.paymentMethod, header.soldAt],
    );
  }
  const warnings: string[] = [];
  if (revenue < cogs) warnings.push("Esta venda ficou abaixo do custo da mercadoria");
  const gross = revenue - cogs;
  const net = gross - header.feesCents - header.deliveryCents;
  await audit(q, storeId, userId, "vender", "venda", id, code);
  return {
    id,
    number: code,
    revenueCents: revenue,
    cogsCents: cogs,
    grossCents: gross,
    feesCents: header.feesCents,
    deliveryCents: header.deliveryCents,
    netCents: net,
    warnings,
    items,
  };
}

export async function createSale(q: Q, storeId: string, userId: string, input: SaleIn): Promise<SaleResult> {
  const grosses = input.items.map((it) => {
    const gross = it.quantity * it.unitPriceCents - (it.discountCents ?? 0);
    if (gross < 0) throw new BizError("Desconto do item maior que o valor");
    return gross;
  });
  const grossSum = grosses.reduce((a, b) => a + b, 0);
  const orderDiscount = input.discountCents ?? 0;
  if (orderDiscount > grossSum) throw new BizError("Desconto do pedido maior que o total");
  const shares = allocateByWeight(grosses, orderDiscount);
  const nets = grosses.map((g, i) => g - shares[i]);

  let customerId = input.customerId && input.customerId.length > 0 ? input.customerId : null;
  let customerName = input.customerName?.trim() ?? "";
  if (customerId) {
    const rows = await q<Record<string, unknown>>(`select name from customers where id=$1 and store_id=$2`, [customerId, storeId]);
    if (!rows[0]) throw new BizError("Cliente não encontrado");
    customerName = text(rows[0].name);
  } else if (customerName) {
    const created = await createCustomer(q, storeId, { name: customerName });
    customerId = created.id;
  }

  const slices: Slice[] = [];
  const locked = new Map<string, Awaited<ReturnType<typeof lockProductLots>>>();
  for (let i = 0; i < input.items.length; i += 1) {
    const line = input.items[i];
    const prod = await productName(q, storeId, line.productId);
    if (!locked.has(line.productId)) locked.set(line.productId, await lockProductLots(q, storeId, line.productId));
    const lots = locked.get(line.productId)!;
    let need = line.quantity;
    let revLeft = nets[i];
    let qtyLeft = line.quantity;
    for (const lot of lots) {
      if (need === 0) break;
      const take = Math.min(need, lot.qty_available);
      if (take === 0) continue;
      const bearing = bearingOf(lot);
      const cost = takeProportional(lot.landed_total_cents - lot.cost_consumed_cents, bearing, take);
      const revenue = takeProportional(revLeft, qtyLeft, take);
      lot.qty_available -= take;
      lot.qty_sold += take;
      lot.cost_consumed_cents += cost;
      slices.push({ lotId: lot.id, productId: line.productId, quantity: take, cogs: cost, revenue });
      need -= take;
      revLeft -= revenue;
      qtyLeft -= take;
    }
    if (need > 0) throw new BizError(`Estoque insuficiente para "${prod.name}". Disponível menor que ${line.quantity}.`);
  }
  for (const lots of locked.values()) {
    for (const lot of lots) await saveLot(q, storeId, lot);
  }
  return openSale(
    q,
    storeId,
    userId,
    {
      customerId,
      customerName,
      soldAt: input.soldAt,
      paymentMethod: input.paymentMethod?.trim() ?? "",
      discountCents: orderDiscount,
      feesCents: input.feesCents ?? 0,
      deliveryCents: input.deliveryCents ?? 0,
      notes: input.notes?.trim() ?? "",
      payNow: input.payNow,
      paidCents: input.paidCents,
    },
    slices,
  );
}

export async function convertReservation(q: Q, storeId: string, userId: string, input: ConvIn): Promise<SaleResult> {
  const rows = await q<Record<string, unknown>>(
    `select id, status, product_id, quantity, customer_name from reservations where id=$1 and store_id=$2 for update`,
    [input.reservationId, storeId],
  );
  if (!rows[0]) throw new BizError("Reserva não encontrada");
  if (text(rows[0].status) !== "active") throw new BizError("Esta reserva não está ativa");
  const productId = text(rows[0].product_id);
  const quantity = num(rows[0].quantity);
  const gross = quantity * input.unitPriceCents - (input.discountCents ?? 0);
  if (gross < 0) throw new BizError("Desconto maior que o valor da reserva");
  const allocs = await q<Record<string, unknown>>(
    `select purchase_item_id, quantity from reservation_allocs where reservation_id=$1`,
    [input.reservationId],
  );
  let revLeft = gross;
  let qtyLeft = quantity;
  const slices: Slice[] = [];
  for (const a of allocs) {
    const lot = await lockLot(q, storeId, text(a.purchase_item_id));
    const take = num(a.quantity);
    if (lot.qty_reserved < take) throw new BizError("Reserva inconsistente com o lote");
    const cost = takeProportional(lot.landed_total_cents - lot.cost_consumed_cents, bearingOf(lot), take);
    const revenue = takeProportional(revLeft, qtyLeft, take);
    lot.qty_reserved -= take;
    lot.qty_sold += take;
    lot.cost_consumed_cents += cost;
    await saveLot(q, storeId, lot);
    slices.push({ lotId: lot.id, productId, quantity: take, cogs: cost, revenue });
    revLeft -= revenue;
    qtyLeft -= take;
  }
  if (qtyLeft !== 0) throw new BizError("A reserva não fecha com os lotes");
  await q(`update reservations set status='converted' where id=$1`, [input.reservationId]);
  return openSale(
    q,
    storeId,
    userId,
    {
      customerId: null,
      customerName: text(rows[0].customer_name),
      soldAt: input.soldAt,
      paymentMethod: input.paymentMethod?.trim() ?? "",
      discountCents: input.discountCents ?? 0,
      feesCents: input.feesCents ?? 0,
      deliveryCents: input.deliveryCents ?? 0,
      notes: input.notes?.trim() ?? "",
      payNow: input.payNow,
    },
    slices,
  );
}

async function salePaid(q: Q, storeId: string, saleId: string) {
  const rows = await q<Record<string, unknown>>(
    `select coalesce(sum(case when direction='in' then amount_cents else -amount_cents end),0) as net
     from payments where store_id=$1 and sale_id=$2`,
    [storeId, saleId],
  );
  return num(rows[0]?.net);
}

export async function listSales(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(
    `select s.id, s.number, s.sold_at::text as sold_at, s.customer_name, s.status, s.payment_method,
       s.fees_cents, s.delivery_cents,
       coalesce(sum(si.net_revenue_cents),0) revenue,
       coalesce(sum(si.revenue_returned_cents),0) revenue_returned,
       coalesce(sum(si.cogs_cents),0) cogs,
       coalesce(sum(si.cogs_returned_cents),0) cogs_returned
     from sales s
     left join sale_items si on si.sale_id=s.id
     where s.store_id=$1
     group by s.id
     order by s.sold_at desc, s.created_at desc
     limit 200`,
    [storeId],
  );
  const pays = await q<Record<string, unknown>>(
    `select sale_id, coalesce(sum(case when direction='in' then amount_cents else -amount_cents end),0) as net
     from payments where store_id=$1 and sale_id is not null group by sale_id`,
    [storeId],
  );
  const paid = new Map(pays.map((p) => [text(p.sale_id), num(p.net)]));
  return rows.map((r) => {
    const revenue = num(r.revenue) - num(r.revenue_returned);
    const cogs = num(r.cogs) - num(r.cogs_returned);
    const fees = num(r.fees_cents);
    const delivery = num(r.delivery_cents);
    const due = text(r.status) === "cancelled" ? 0 : revenue;
    return {
      id: text(r.id),
      number: text(r.number),
      soldAt: text(r.sold_at).slice(0, 10),
      customerName: text(r.customer_name),
      status: text(r.status),
      paymentMethod: text(r.payment_method),
      revenueCents: revenue,
      cogsCents: cogs,
      feesCents: fees,
      deliveryCents: delivery,
      grossCents: revenue - cogs,
      netCents: revenue - cogs - fees - delivery,
      paidCents: paid.get(text(r.id)) ?? 0,
      dueCents: due,
    };
  });
}

export async function getSale(q: Q, storeId: string, id: string) {
  const head = await q<Record<string, unknown>>(
    `select * from sales where id=$1 and store_id=$2`,
    [id, storeId],
  );
  if (!head[0]) throw new BizError("Venda não encontrada");
  const items = await q<Record<string, unknown>>(
    `select si.id, si.product_id, p.name, p.sku, si.quantity, si.qty_returned, si.net_revenue_cents,
       si.revenue_returned_cents, si.cogs_cents, si.cogs_returned_cents, si.unit_price_cents
     from sale_items si join products p on p.id=si.product_id
     where si.sale_id=$1 and si.store_id=$2`,
    [id, storeId],
  );
  const payments = await q<Record<string, unknown>>(
    `select id, direction, amount_cents, method, paid_at::text as paid_at, notes
     from payments where sale_id=$1 and store_id=$2 order by paid_at, created_at`,
    [id, storeId],
  );
  const h = head[0];
  return {
    id,
    number: text(h.number),
    soldAt: text(h.sold_at).slice(0, 10),
    customerName: text(h.customer_name),
    status: text(h.status),
    paymentMethod: text(h.payment_method),
    discountCents: num(h.discount_cents),
    feesCents: num(h.fees_cents),
    deliveryCents: num(h.delivery_cents),
    notes: text(h.notes),
    items: items.map((i) => ({
      id: text(i.id),
      productId: text(i.product_id),
      name: text(i.name),
      sku: text(i.sku),
      quantity: num(i.quantity),
      qtyReturned: num(i.qty_returned),
      unitPriceCents: num(i.unit_price_cents),
      revenueCents: num(i.net_revenue_cents),
      revenueReturnedCents: num(i.revenue_returned_cents),
      cogsCents: num(i.cogs_cents),
      cogsReturnedCents: num(i.cogs_returned_cents),
    })),
    payments: payments.map((p) => ({
      id: text(p.id),
      direction: text(p.direction),
      amountCents: num(p.amount_cents),
      method: text(p.method),
      paidAt: text(p.paid_at).slice(0, 10),
      notes: text(p.notes),
    })),
  };
}

export async function cancelSale(q: Q, storeId: string, userId: string, id: string) {
  const sale = await getSale(q, storeId, id);
  if (sale.status !== "confirmed") throw new BizError("Esta venda não pode ser cancelada");
  if (sale.items.some((i) => i.qtyReturned > 0)) {
    throw new BizError("Esta venda já tem devolução. Devolva o restante em vez de cancelar tudo.");
  }
  for (const item of sale.items) {
    const full = await q<Record<string, unknown>>(
      `select purchase_item_id from sale_items where id=$1 and store_id=$2`,
      [item.id, storeId],
    );
    const lot = await lockLot(q, storeId, text(full[0]?.purchase_item_id));
    if (lot.qty_sold < item.quantity) throw new BizError("Estoque da venda está inconsistente");
    lot.qty_sold -= item.quantity;
    lot.qty_available += item.quantity;
    lot.cost_consumed_cents -= item.cogsCents;
    if (lot.cost_consumed_cents < 0) lot.cost_consumed_cents = 0;
    await saveLot(q, storeId, lot);
    await move(q, storeId, item.productId, lot.id, "sale_cancel", item.quantity, "Cancelamento de venda", sale.number, sale.soldAt);
  }
  const paid = await salePaid(q, storeId, id);
  if (paid > 0) {
    await q(
      `insert into payments (id, store_id, sale_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'out',$4,$5,$6,'Estorno de venda cancelada')`,
      [nid(), storeId, id, paid, sale.paymentMethod, sale.soldAt],
    );
  }
  await q(`update sales set status='cancelled' where id=$1 and store_id=$2`, [id, storeId]);
  await audit(q, storeId, userId, "cancelar", "venda", id, sale.number);
  return { ok: true };
}

export async function returnSale(q: Q, storeId: string, userId: string, input: RetIn) {
  const sale = await getSale(q, storeId, input.saleId);
  if (sale.status !== "confirmed") throw new BizError("Não é possível devolver uma venda cancelada");
  for (const line of input.items) {
    const item = sale.items.find((i) => i.id === line.saleItemId);
    if (!item) throw new BizError("Item da venda não encontrado");
    const leftQty = item.quantity - item.qtyReturned;
    if (line.quantity > leftQty) throw new BizError(`Devolução maior que o saldo de "${item.name}"`);
    const cogsLeft = item.cogsCents - item.cogsReturnedCents;
    const revLeft = item.revenueCents - item.revenueReturnedCents;
    const cogsBack = takeProportional(cogsLeft, leftQty, line.quantity);
    const revBack = takeProportional(revLeft, leftQty, line.quantity);
    const lotRow = await q<Record<string, unknown>>(
      `select purchase_item_id from sale_items where id=$1 and store_id=$2`,
      [item.id, storeId],
    );
    const lot = await lockLot(q, storeId, text(lotRow[0]?.purchase_item_id));
    if (lot.qty_sold < line.quantity) throw new BizError("Quantidade vendida insuficiente para devolver");
    lot.qty_sold -= line.quantity;
    if (line.destination === "available") lot.qty_available += line.quantity;
    else lot.qty_defective += line.quantity;
    lot.cost_consumed_cents -= cogsBack;
    if (lot.cost_consumed_cents < 0) lot.cost_consumed_cents = 0;
    await saveLot(q, storeId, lot);
    await q(
      `update sale_items set qty_returned=qty_returned+$3, revenue_returned_cents=revenue_returned_cents+$4, cogs_returned_cents=cogs_returned_cents+$5
       where id=$1 and store_id=$2`,
      [item.id, storeId, line.quantity, revBack, cogsBack],
    );
    await q(
      `insert into sale_returns (id, store_id, sale_id, sale_item_id, quantity, revenue_cents, cogs_cents, destination, returned_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [nid(), storeId, sale.id, item.id, line.quantity, revBack, cogsBack, line.destination, input.returnedAt],
    );
    await move(
      q, storeId, item.productId, lot.id,
      line.destination === "available" ? "return_available" : "return_defective",
      line.quantity,
      "Devolução de venda",
      sale.number,
      input.returnedAt,
    );
  }
  const refund = input.refundCents ?? 0;
  if (refund > 0) {
    const paid = await salePaid(q, storeId, sale.id);
    if (refund > paid) throw new BizError("Estorno maior do que o valor recebido desta venda");
    await q(
      `insert into payments (id, store_id, sale_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'out',$4,$5,$6,'Estorno de devolução')`,
      [nid(), storeId, sale.id, refund, sale.paymentMethod, input.returnedAt],
    );
  }
  await audit(q, storeId, userId, "devolver", "venda", sale.id, sale.number);
  return { ok: true };
}

async function purchaseBalance(q: Q, storeId: string, purchaseId: string) {
  const dueRows = await q<Record<string, unknown>>(
    `select coalesce(sum(landed_total_cents),0) as due from purchase_items where purchase_id=$1 and store_id=$2 and qty_cancelled=0`,
    [purchaseId, storeId],
  );
  const payRows = await q<Record<string, unknown>>(
    `select coalesce(sum(case when direction='out' then amount_cents else -amount_cents end),0) as net
     from payments where purchase_id=$1 and store_id=$2`,
    [purchaseId, storeId],
  );
  return { due: num(dueRows[0]?.due), paid: num(payRows[0]?.net) };
}

export async function addPayment(q: Q, storeId: string, userId: string, input: PayIn) {
  if (input.saleId) {
    const sale = await getSale(q, storeId, input.saleId);
    if (sale.status !== "confirmed") throw new BizError("Venda cancelada não recebe pagamento");
    const due = sale.items.reduce((a, i) => a + (i.revenueCents - i.revenueReturnedCents), 0);
    const paid = await salePaid(q, storeId, sale.id);
    if (input.direction === "in" && paid + input.amountCents > due) {
      throw new BizError("Pagamento maior que o saldo da venda");
    }
    if (input.direction === "out" && input.amountCents > paid) {
      throw new BizError("Estorno maior que o valor recebido");
    }
    await q(
      `insert into payments (id, store_id, sale_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [nid(), storeId, sale.id, input.direction, input.amountCents, input.method?.trim() ?? "", input.paidAt, input.notes?.trim() ?? ""],
    );
  } else if (input.purchaseId) {
    const exists = await q(`select id from purchases where id=$1 and store_id=$2`, [input.purchaseId, storeId]);
    if (!exists[0]) throw new BizError("Compra não encontrada");
    const bal = await purchaseBalance(q, storeId, input.purchaseId);
    if (input.direction === "out" && bal.paid + input.amountCents > bal.due) {
      throw new BizError("Pagamento maior que o valor da compra");
    }
    if (input.direction === "in" && input.amountCents > bal.paid) {
      throw new BizError("Estorno maior que o valor pago ao fornecedor");
    }
    await q(
      `insert into payments (id, store_id, purchase_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [nid(), storeId, input.purchaseId, input.direction, input.amountCents, input.method?.trim() ?? "", input.paidAt, input.notes?.trim() ?? ""],
    );
  }
  await audit(q, storeId, userId, "pagamento", input.saleId ? "venda" : "compra", input.saleId ?? input.purchaseId ?? "", String(input.amountCents));
  return { ok: true };
}

export async function deletePayment(q: Q, storeId: string, userId: string, id: string) {
  const rows = await q<Record<string, unknown>>(`select id from payments where id=$1 and store_id=$2`, [id, storeId]);
  if (!rows[0]) throw new BizError("Pagamento não encontrado");
  await q(`delete from payments where id=$1 and store_id=$2`, [id, storeId]);
  await audit(q, storeId, userId, "excluir_pagamento", "pagamento", id, "");
  return { ok: true };
}

export async function listPayments(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(
    `select pa.id, pa.direction, pa.amount_cents, pa.method, pa.paid_at::text as paid_at, pa.notes,
       pa.sale_id, pa.purchase_id, pa.expense_id, s.number as sale_number, pu.number as purchase_number
     from payments pa
     left join sales s on s.id=pa.sale_id
     left join purchases pu on pu.id=pa.purchase_id
     where pa.store_id=$1
     order by pa.paid_at desc, pa.created_at desc
     limit 300`,
    [storeId],
  );
  return rows.map((r) => ({
    id: text(r.id),
    direction: text(r.direction),
    amountCents: num(r.amount_cents),
    method: text(r.method),
    paidAt: text(r.paid_at).slice(0, 10),
    notes: text(r.notes),
    saleNumber: text(r.sale_number),
    purchaseNumber: text(r.purchase_number),
    expenseId: r.expense_id ? text(r.expense_id) : "",
  }));
}

export async function createExpense(q: Q, storeId: string, userId: string, input: ExpIn) {
  const id = nid();
  await q(
    `insert into expenses (id, store_id, category, description, amount_cents, spent_at, notes) values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, storeId, input.category, input.description.trim(), input.amountCents, input.spentAt, input.notes?.trim() ?? ""],
  );
  if (input.paid) {
    await q(
      `insert into payments (id, store_id, expense_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'out',$4,$5,$6,'Despesa paga')`,
      [nid(), storeId, id, input.amountCents, input.method?.trim() ?? "", input.spentAt],
    );
  }
  await audit(q, storeId, userId, "despesa", "despesa", id, input.description.trim());
  return { id };
}

export async function listExpenses(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(
    `select id, category, description, amount_cents, spent_at::text as spent_at, notes
     from expenses where store_id=$1 order by spent_at desc, created_at desc limit 300`,
    [storeId],
  );
  return rows.map((r) => ({
    id: text(r.id),
    category: text(r.category),
    description: text(r.description),
    amountCents: num(r.amount_cents),
    spentAt: text(r.spent_at).slice(0, 10),
    notes: text(r.notes),
  }));
}

export async function deleteExpense(q: Q, storeId: string, userId: string, id: string) {
  const rows = await q(`select id from expenses where id=$1 and store_id=$2`, [id, storeId]);
  if (!rows[0]) throw new BizError("Despesa não encontrada");
  await q(`delete from payments where expense_id=$1 and store_id=$2`, [id, storeId]);
  await q(`delete from expenses where id=$1 and store_id=$2`, [id, storeId]);
  await audit(q, storeId, userId, "excluir_despesa", "despesa", id, "");
  return { ok: true };
}

export async function stockOverview(q: Q, storeId: string) {
  const products = await q<Record<string, unknown>>(
    `select p.id, p.sku, p.name, p.min_stock,
       coalesce(sum(i.qty_available),0) available,
       coalesce(sum(i.qty_reserved),0) reserved,
       coalesce(sum(i.qty_transit),0) transit,
       coalesce(sum(i.qty_unchecked),0) unchecked,
       coalesce(sum(i.qty_defective),0) defective,
       coalesce(sum(i.qty_planned),0) planned
     from products p
     left join purchase_items i on i.product_id=p.id and i.store_id=p.store_id
     where p.store_id=$1 and p.archived=false
     group by p.id
     order by p.name`,
    [storeId],
  );
  const movements = await q<Record<string, unknown>>(
    `select m.kind, m.quantity, m.reason, m.origin, m.occurred_on::text as occurred_on, p.name
     from stock_movements m join products p on p.id=m.product_id
     where m.store_id=$1
     order by m.created_at desc limit 80`,
    [storeId],
  );
  const reservations = await listReservations(q, storeId);
  const list = products.map((p) => ({
    id: text(p.id),
    sku: text(p.sku),
    name: text(p.name),
    minStock: num(p.min_stock),
    available: num(p.available),
    reserved: num(p.reserved),
    transit: num(p.transit),
    unchecked: num(p.unchecked),
    defective: num(p.defective),
    planned: num(p.planned),
  }));
  const totals = list.reduce(
    (a, p) => ({
      available: a.available + p.available,
      reserved: a.reserved + p.reserved,
      transit: a.transit + p.transit,
      unchecked: a.unchecked + p.unchecked,
      defective: a.defective + p.defective,
      planned: a.planned + p.planned,
    }),
    { available: 0, reserved: 0, transit: 0, unchecked: 0, defective: 0, planned: 0 },
  );
  return {
    totals,
    products: list,
    reservations: reservations.filter((r) => r.status === "active"),
    movements: movements.map((m) => ({
      kind: text(m.kind),
      quantity: num(m.quantity),
      reason: text(m.reason),
      origin: text(m.origin),
      occurredOn: text(m.occurred_on).slice(0, 10),
      name: text(m.name),
    })),
  };
}

import { allocateByWeight } from "./calc.ts";
import { BizError } from "./errors.ts";
import type { Q } from "./query.ts";
import { LOT_SQL, bearingOf, lotBalanced, mapLot, num, text, type Lot } from "./rows.ts";
import type {
  CreateCategory,
  CreateProduct,
  CreatePurchase,
  ListProducts,
  ReceivePurchase,
  CheckPurchase,
  SupplierInput,
  UpdateProduct,
  UpdatePurchase,
  UpdateSupplier,
} from "./schemas.ts";
import type { z } from "zod";

type Cat = z.infer<typeof CreateCategory>;
type ProdIn = z.infer<typeof CreateProduct>;
type ProdUp = z.infer<typeof UpdateProduct>;
type ListIn = z.infer<typeof ListProducts>;
type PurIn = z.infer<typeof CreatePurchase>;
type PurUp = z.infer<typeof UpdatePurchase>;
type RecIn = z.infer<typeof ReceivePurchase>;
type CheckIn = z.infer<typeof CheckPurchase>;
type SupIn = z.infer<typeof SupplierInput>;
type SupUp = z.infer<typeof UpdateSupplier>;

const nid = () => crypto.randomUUID();

function cleanId(v: string | null | undefined): string | null {
  return v && v.length > 0 ? v : null;
}

function assertPhoto(photo: string) {
  if (!photo) return;
  if (!photo.startsWith("data:image/") || photo.length > 480_000) {
    throw new BizError("Use uma imagem JPG ou PNG de até 350 KB");
  }
}

export async function ensureStore(q: Q, userId: string): Promise<string> {
  await q(`select pg_advisory_xact_lock(hashtext($1))`, [userId]);
  const found = await q<{ store_id: string }>(
    `select store_id from store_members where user_id=$1 order by created_at asc limit 1`,
    [userId],
  );
  if (found[0]) return found[0].store_id;
  const id = nid();
  await q(`insert into stores (id, name) values ($1, 'ROUTE 832 STORE')`, [id]);
  await q(`insert into store_members (store_id, user_id, role) values ($1,$2,'owner')`, [id, userId]);
  await audit(q, id, userId, "criar", "loja", id, "Loja criada");
  return id;
}

export async function audit(
  q: Q,
  storeId: string,
  userId: string,
  action: string,
  entity: string,
  entityId: string,
  detail: string,
) {
  await q(
    `insert into audit_log (id, store_id, user_id, action, entity, entity_id, detail) values ($1,$2,$3,$4,$5,$6,$7)`,
    [nid(), storeId, userId, action, entity, entityId, detail.slice(0, 500)],
  );
}

async function nextCode(q: Q, storeId: string, kind: string, prefix: string) {
  const rows = await q<{ n: number }>(
    `insert into doc_counters (store_id, kind, n) values ($1,$2,1)
     on conflict (store_id, kind) do update set n = doc_counters.n + 1
     returning n`,
    [storeId, kind],
  );
  return `${prefix}${String(num(rows[0]?.n)).padStart(4, "0")}`;
}

export async function move(
  q: Q,
  storeId: string,
  productId: string,
  lotId: string | null,
  kind: string,
  quantity: number,
  reason: string,
  origin: string,
  occurredOn: string,
) {
  if (quantity <= 0) return;
  await q(
    `insert into stock_movements (id, store_id, product_id, purchase_item_id, kind, quantity, reason, origin, occurred_on)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [nid(), storeId, productId, lotId, kind, quantity, reason.slice(0, 300), origin.slice(0, 80), occurredOn],
  );
}

export async function saveLot(q: Q, storeId: string, l: Lot) {
  if (!lotBalanced(l)) throw new BizError("Inconsistência de quantidade no lote");
  await q(
    `update purchase_items set qty_planned=$2, qty_transit=$3, qty_unchecked=$4, qty_available=$5,
      qty_reserved=$6, qty_sold=$7, qty_defective=$8, qty_cancelled=$9, cost_consumed_cents=$10
     where id=$1 and store_id=$11`,
    [
      l.id,
      l.qty_planned,
      l.qty_transit,
      l.qty_unchecked,
      l.qty_available,
      l.qty_reserved,
      l.qty_sold,
      l.qty_defective,
      l.qty_cancelled,
      l.cost_consumed_cents,
      storeId,
    ],
  );
}

export async function lockProductLots(q: Q, storeId: string, productId: string): Promise<Lot[]> {
  const rows = await q<Record<string, unknown>>(
    `select ${LOT_SQL} from purchase_items where store_id=$1 and product_id=$2 order by id for update`,
    [storeId, productId],
  );
  return rows.map(mapLot).sort(compareLots);
}

function compareLots(a: Lot, b: Lot) {
  const an = Number(a.purchase_number.match(/(\d+)$/)?.[1] ?? 0);
  const bn = Number(b.purchase_number.match(/(\d+)$/)?.[1] ?? 0);
  if (an !== bn) return an - bn;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
  return a.id.localeCompare(b.id);
}

export async function lockLot(q: Q, storeId: string, id: string): Promise<Lot> {
  const rows = await q<Record<string, unknown>>(
    `select ${LOT_SQL} from purchase_items where store_id=$1 and id=$2 for update`,
    [storeId, id],
  );
  if (!rows[0]) throw new BizError("Lote não encontrado");
  return mapLot(rows[0]);
}

async function refreshPurchase(q: Q, storeId: string, purchaseId: string) {
  const rows = await q<Record<string, unknown>>(
    `select qty_original, qty_planned, qty_transit, qty_unchecked, qty_available, qty_reserved, qty_sold, qty_defective, qty_cancelled
     from purchase_items where purchase_id=$1 and store_id=$2`,
    [purchaseId, storeId],
  );
  if (!rows.length) return;
  const items = rows.map((r) => ({
    original: num(r.qty_original),
    planned: num(r.qty_planned),
    transit: num(r.qty_transit),
    unchecked: num(r.qty_unchecked),
    available: num(r.qty_available),
    reserved: num(r.qty_reserved),
    sold: num(r.qty_sold),
    defective: num(r.qty_defective),
    cancelled: num(r.qty_cancelled),
  }));
  let status = "checked";
  if (items.every((i) => i.cancelled === i.original)) status = "cancelled";
  else if (items.some((i) => i.transit > 0)) {
    const moved = items.some((i) => i.unchecked + i.available + i.reserved + i.sold + i.defective > 0);
    status = moved ? "partial" : "purchased";
  } else if (items.some((i) => i.planned > 0) && items.every((i) => i.transit + i.unchecked + i.available + i.reserved + i.sold + i.defective === 0)) {
    status = "planned";
  } else if (items.some((i) => i.unchecked > 0)) status = "received";
  await q(`update purchases set status=$2 where id=$1 and store_id=$3`, [purchaseId, status, storeId]);
}

export type Roll = {
  available: number;
  reserved: number;
  transit: number;
  unchecked: number;
  planned: number;
  sold: number;
  defective: number;
  invested: number;
  remainingCost: number;
  bearing: number;
  warehouse: number;
};

export async function rollupMap(q: Q, storeId: string): Promise<Map<string, Roll>> {
  const rows = await q<Record<string, unknown>>(
    `select product_id,
       coalesce(sum(qty_available),0) available,
       coalesce(sum(qty_reserved),0) reserved,
       coalesce(sum(qty_transit),0) transit,
       coalesce(sum(qty_unchecked),0) unchecked,
       coalesce(sum(qty_planned),0) planned,
       coalesce(sum(qty_sold),0) sold,
       coalesce(sum(qty_defective),0) defective,
       coalesce(sum(case when qty_cancelled=0 and qty_planned=0 then landed_total_cents else 0 end),0) invested,
       coalesce(sum(case when qty_cancelled=qty_original then 0 else landed_total_cents - cost_consumed_cents end),0) remaining_cost,
       coalesce(sum(qty_transit+qty_unchecked+qty_available+qty_reserved+qty_defective),0) bearing,
       coalesce(sum(qty_unchecked+qty_available+qty_reserved+qty_defective),0) warehouse
     from purchase_items where store_id=$1 group by product_id`,
    [storeId],
  );
  const map = new Map<string, Roll>();
  for (const r of rows) {
    map.set(text(r.product_id), {
      available: num(r.available),
      reserved: num(r.reserved),
      transit: num(r.transit),
      unchecked: num(r.unchecked),
      planned: num(r.planned),
      sold: num(r.sold),
      defective: num(r.defective),
      invested: num(r.invested),
      remainingCost: num(r.remaining_cost),
      bearing: num(r.bearing),
      warehouse: num(r.warehouse),
    });
  }
  return map;
}

async function categoryIdFor(q: Q, storeId: string, categoryId: string | null | undefined, newCategory?: string) {
  const fresh = newCategory?.trim();
  if (fresh) {
    const found = await q<{ id: string }>(
      `select id from categories where store_id=$1 and lower(name)=lower($2) limit 1`,
      [storeId, fresh],
    );
    if (found[0]) return found[0].id;
    const id = nid();
    await q(`insert into categories (id, store_id, name) values ($1,$2,$3)`, [id, storeId, fresh]);
    return id;
  }
  const id = cleanId(categoryId);
  if (!id) return null;
  const ok = await q(`select id from categories where id=$1 and store_id=$2`, [id, storeId]);
  if (!ok[0]) throw new BizError("Categoria não encontrada");
  return id;
}

export async function listCategories(q: Q, storeId: string) {
  return q<{ id: string; name: string }>(
    `select id, name from categories where store_id=$1 order by name`,
    [storeId],
  );
}

export async function createCategory(q: Q, storeId: string, _userId: string, input: Cat) {
  const id = nid();
  try {
    await q(`insert into categories (id, store_id, name) values ($1,$2,$3)`, [id, storeId, input.name.trim()]);
  } catch (e) {
    const code = typeof e === "object" && e && "code" in e ? String((e as { code: string }).code) : "";
    if (code === "23505") throw new BizError("Já existe uma categoria com esse nome");
    throw e;
  }
  return { id };
}

export async function deleteCategory(q: Q, storeId: string, id: string) {
  const used = await q(`select id from products where store_id=$1 and category_id=$2 limit 1`, [storeId, id]);
  if (used[0]) throw new BizError("Há produtos nessa categoria. Troque a categoria deles antes.");
  await q(`delete from categories where id=$1 and store_id=$2`, [id, storeId]);
  return { ok: true };
}

export type SupplierRow = {
  id: string;
  name: string;
  contact: string;
  whatsapp: string;
  city: string;
  notes: string;
};

export async function listSuppliers(q: Q, storeId: string) {
  return q<SupplierRow>(
    `select id, name, contact, whatsapp, city, notes from suppliers where store_id=$1 order by name`,
    [storeId],
  );
}

export async function createSupplier(q: Q, storeId: string, _userId: string, input: SupIn) {
  const id = nid();
  await q(
    `insert into suppliers (id, store_id, name, contact, whatsapp, city, notes) values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, storeId, input.name.trim(), input.contact?.trim() ?? "", input.whatsapp?.trim() ?? "", input.city?.trim() ?? "", input.notes?.trim() ?? ""],
  );
  return { id };
}

export async function updateSupplier(q: Q, storeId: string, _userId: string, input: SupUp) {
  const res = await q(
    `update suppliers set name=$3, contact=$4, whatsapp=$5, city=$6, notes=$7 where id=$1 and store_id=$2 returning id`,
    [input.id, storeId, input.name.trim(), input.contact?.trim() ?? "", input.whatsapp?.trim() ?? "", input.city?.trim() ?? "", input.notes?.trim() ?? ""],
  );
  if (!res[0]) throw new BizError("Fornecedor não encontrado");
  return { ok: true };
}

export async function deleteSupplier(q: Q, storeId: string, id: string) {
  const used = await q(`select id from purchases where store_id=$1 and supplier_id=$2 limit 1`, [storeId, id]);
  if (used[0]) throw new BizError("Este fornecedor tem compras. O histórico não pode ser apagado.");
  await q(`update products set supplier_id=null where store_id=$1 and supplier_id=$2`, [storeId, id]);
  await q(`delete from suppliers where id=$1 and store_id=$2`, [id, storeId]);
  return { ok: true };
}

export async function supplierDetail(q: Q, storeId: string, id: string) {
  const rows = await q<SupplierRow>(
    `select id, name, contact, whatsapp, city, notes from suppliers where id=$1 and store_id=$2`,
    [id, storeId],
  );
  if (!rows[0]) throw new BizError("Fornecedor não encontrado");
  const purchases = await q<Record<string, unknown>>(
    `select pu.id, pu.number, pu.purchased_at::text as purchased_at, pu.status,
       coalesce(sum(i.landed_total_cents),0) as total
     from purchases pu
     left join purchase_items i on i.purchase_id=pu.id
     where pu.store_id=$1 and pu.supplier_id=$2
     group by pu.id
     order by pu.purchased_at desc`,
    [storeId, id],
  );
  const prices = await q<Record<string, unknown>>(
    `select p.name,
       count(*)::int as lots,
       min(i.unit_cost_cents) as min_unit,
       max(i.unit_cost_cents) as max_unit,
       round(sum(i.unit_cost_cents * i.qty_original)::numeric / nullif(sum(i.qty_original),0)) as avg_unit
     from purchase_items i
     join purchases pu on pu.id=i.purchase_id
     join products p on p.id=i.product_id
     where pu.store_id=$1 and pu.supplier_id=$2 and i.qty_cancelled=0
     group by p.id, p.name
     order by p.name`,
    [storeId, id],
  );
  return {
    supplier: rows[0],
    purchases: purchases.map((p) => ({
      id: text(p.id),
      number: text(p.number),
      purchasedAt: text(p.purchased_at).slice(0, 10),
      status: text(p.status),
      totalCents: num(p.total),
    })),
    prices: prices.map((p) => ({
      name: text(p.name),
      lots: num(p.lots),
      minCents: num(p.min_unit),
      maxCents: num(p.max_unit),
      avgCents: num(p.avg_unit),
    })),
  };
}

export async function listCustomers(q: Q, storeId: string) {
  return q<{ id: string; name: string; phone: string; notes: string }>(
    `select id, name, phone, notes from customers where store_id=$1 order by name`,
    [storeId],
  );
}

export async function createCustomer(
  q: Q,
  storeId: string,
  input: { name: string; phone?: string; notes?: string },
) {
  const id = nid();
  await q(`insert into customers (id, store_id, name, phone, notes) values ($1,$2,$3,$4,$5)`, [
    id,
    storeId,
    input.name.trim(),
    input.phone?.trim() ?? "",
    input.notes?.trim() ?? "",
  ]);
  return { id, name: input.name.trim() };
}

async function requireActiveProduct(q: Q, storeId: string, productId: string) {
  const rows = await q<Record<string, unknown>>(
    `select id, name, archived from products where id=$1 and store_id=$2`,
    [productId, storeId],
  );
  if (!rows[0]) throw new BizError("Produto não encontrado");
  if (rows[0].archived === true) throw new BizError(`"${text(rows[0].name)}" está arquivado`);
  return { id: text(rows[0].id), name: text(rows[0].name) };
}

function emptyRoll(): Roll {
  return {
    available: 0, reserved: 0, transit: 0, unchecked: 0, planned: 0, sold: 0, defective: 0,
    invested: 0, remainingCost: 0, bearing: 0, warehouse: 0,
  };
}

export async function listProducts(q: Q, storeId: string, input: ListIn) {
  const term = input.q?.trim().replace(/[%_\\]/g, "") ?? "";
  const pattern = `%${term}%`;
  const rows = await q<Record<string, unknown>>(
    `select p.id, p.sku, p.name, p.brand, p.sale_price_cents, p.min_stock, p.archived,
       c.name as category_name, s.name as supplier_name, (p.photo <> '') as has_photo
     from products p
     left join categories c on c.id=p.category_id
     left join suppliers s on s.id=p.supplier_id
     where p.store_id=$1
       and ($2::boolean or p.archived=false)
       and ($3='' or p.name ilike $4 or p.sku ilike $4 or p.brand ilike $4)
     order by p.name
     limit 300`,
    [storeId, Boolean(input.archived), term, pattern],
  );
  const rolls = await rollupMap(q, storeId);
  const { averageUnitCost } = await import("./calc.ts");
  return rows.map((r) => {
    const roll = rolls.get(text(r.id)) ?? emptyRoll();
    const onHand = roll.available + roll.reserved;
    const avg = averageUnitCost(roll.remainingCost, roll.bearing, onHand);
    const price = num(r.sale_price_cents);
    return {
      id: text(r.id),
      sku: text(r.sku),
      name: text(r.name),
      brand: text(r.brand),
      categoryName: text(r.category_name),
      supplierName: text(r.supplier_name),
      salePriceCents: price,
      minStock: num(r.min_stock),
      archived: r.archived === true,
      hasPhoto: r.has_photo === true,
      ...roll,
      avgCostCents: avg,
      marginPct: avg != null && price > 0 ? ((price - avg) / price) * 100 : null,
      low: num(r.min_stock) > 0 && onHand <= num(r.min_stock),
    };
  });
}

export async function getProduct(q: Q, storeId: string, id: string) {
  const rows = await q<Record<string, unknown>>(
    `select p.*, c.name as category_name, s.name as supplier_name
     from products p
     left join categories c on c.id=p.category_id
     left join suppliers s on s.id=p.supplier_id
     where p.id=$1 and p.store_id=$2`,
    [id, storeId],
  );
  if (!rows[0]) throw new BizError("Produto não encontrado");
  const p = rows[0];
  const rolls = await rollupMap(q, storeId);
  const roll = rolls.get(id) ?? emptyRoll();
  const { averageUnitCost, warehouseCost } = await import("./calc.ts");
  const onHand = roll.available + roll.reserved;
  const lots = await q<Record<string, unknown>>(
    `select i.id, i.unit_cost_cents, i.allocated_extra_cents, i.landed_total_cents, i.qty_original,
       i.qty_planned, i.qty_transit, i.qty_unchecked, i.qty_available, i.qty_reserved, i.qty_sold,
       i.qty_defective, i.qty_cancelled, pu.number, pu.purchased_at::text as purchased_at, pu.status,
       coalesce(su.name,'') as supplier_name
     from purchase_items i
     join purchases pu on pu.id=i.purchase_id
     left join suppliers su on su.id=pu.supplier_id
     where i.store_id=$1 and i.product_id=$2
     order by i.created_at desc`,
    [storeId, id],
  );
  const history = await q<Record<string, unknown>>(
    `select old_cents, new_cents, created_at from product_price_history
     where store_id=$1 and product_id=$2 order by created_at desc limit 30`,
    [storeId, id],
  );
  const compare = await q<Record<string, unknown>>(
    `select su.name,
       count(*)::int as lots,
       min(i.unit_cost_cents) as min_unit,
       max(i.unit_cost_cents) as max_unit,
       round(sum(i.unit_cost_cents * i.qty_original)::numeric / nullif(sum(i.qty_original),0)) as avg_unit
     from purchase_items i
     join purchases pu on pu.id=i.purchase_id
     join suppliers su on su.id=pu.supplier_id
     where i.store_id=$1 and i.product_id=$2 and i.qty_cancelled=0
     group by su.id, su.name
     order by su.name`,
    [storeId, id],
  );
  const movements = await q<Record<string, unknown>>(
    `select kind, quantity, reason, origin, occurred_on::text as occurred_on
     from stock_movements where store_id=$1 and product_id=$2
     order by created_at desc limit 40`,
    [storeId, id],
  );
  return {
    id,
    sku: text(p.sku),
    name: text(p.name),
    brand: text(p.brand),
    description: text(p.description),
    photo: text(p.photo),
    notes: text(p.notes),
    categoryId: p.category_id ? text(p.category_id) : null,
    categoryName: text(p.category_name),
    supplierId: p.supplier_id ? text(p.supplier_id) : null,
    supplierName: text(p.supplier_name),
    salePriceCents: num(p.sale_price_cents),
    minStock: num(p.min_stock),
    archived: p.archived === true,
    roll,
    avgCostCents: averageUnitCost(roll.remainingCost, roll.bearing, onHand),
    stockCostCents: warehouseCost(roll.remainingCost, roll.bearing, roll.warehouse),
    lots: lots.map((l) => ({
      id: text(l.id),
      number: text(l.number),
      purchasedAt: text(l.purchased_at).slice(0, 10),
      status: text(l.status),
      supplierName: text(l.supplier_name),
      qtyOriginal: num(l.qty_original),
      unitCostCents: num(l.unit_cost_cents),
      extraCents: num(l.allocated_extra_cents),
      landedCents: num(l.landed_total_cents),
      planned: num(l.qty_planned),
      transit: num(l.qty_transit),
      unchecked: num(l.qty_unchecked),
      available: num(l.qty_available),
      reserved: num(l.qty_reserved),
      sold: num(l.qty_sold),
      defective: num(l.qty_defective),
      cancelled: num(l.qty_cancelled),
    })),
    history: history.map((h) => ({
      oldCents: num(h.old_cents),
      newCents: num(h.new_cents),
      at: text(h.created_at),
    })),
    compare: compare.map((c) => ({
      name: text(c.name),
      lots: num(c.lots),
      minCents: num(c.min_unit),
      maxCents: num(c.max_unit),
      avgCents: num(c.avg_unit),
    })),
    movements: movements.map((m) => ({
      kind: text(m.kind),
      quantity: num(m.quantity),
      reason: text(m.reason),
      origin: text(m.origin),
      occurredOn: text(m.occurred_on).slice(0, 10),
    })),
  };
}

export async function createProduct(q: Q, storeId: string, userId: string, input: ProdIn) {
  const photo = input.photo?.trim() ?? "";
  assertPhoto(photo);
  const supplierId = cleanId(input.supplierId);
  if (supplierId) {
    const ok = await q(`select id from suppliers where id=$1 and store_id=$2`, [supplierId, storeId]);
    if (!ok[0]) throw new BizError("Fornecedor não encontrado");
  }
  const categoryId = await categoryIdFor(q, storeId, input.categoryId, input.newCategory);
  const id = nid();
  const sku = await nextCode(q, storeId, "sku", "832-");
  await q(
    `insert into products (id, store_id, sku, name, category_id, brand, description, photo, supplier_id, sale_price_cents, min_stock, notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id, storeId, sku, input.name.trim(), categoryId, input.brand?.trim() ?? "", input.description?.trim() ?? "",
      photo, supplierId, input.salePriceCents, input.minStock ?? 0, input.notes?.trim() ?? "",
    ],
  );
  if (input.salePriceCents > 0) {
    await q(
      `insert into product_price_history (id, store_id, product_id, old_cents, new_cents) values ($1,$2,$3,0,$4)`,
      [nid(), storeId, id, input.salePriceCents],
    );
  }
  let purchaseId: string | null = null;
  if (input.lot && input.lot.quantity > 0) {
    const made = await insertPurchase(q, storeId, userId, {
      supplierId: input.lot.supplierId ?? supplierId,
      purchasedAt: input.lot.purchasedAt,
      expectedAt: input.lot.expectedAt ?? null,
      freightCents: input.lot.freightCents ?? 0,
      feesCents: input.lot.feesCents ?? 0,
      extraCents: input.lot.extraCents ?? 0,
      paymentMethod: input.lot.paymentMethod ?? "",
      status: input.lot.status,
      payNow: input.lot.payNow ?? false,
      notes: input.lot.notes ?? "",
      items: [{ productId: id, quantity: input.lot.quantity, unitCostCents: input.lot.unitCostCents }],
    });
    purchaseId = made.id;
  }
  await audit(q, storeId, userId, "criar", "produto", id, sku);
  return { id, sku, purchaseId };
}

export async function updateProduct(q: Q, storeId: string, userId: string, input: ProdUp) {
  const current = await q<Record<string, unknown>>(
    `select sale_price_cents, photo from products where id=$1 and store_id=$2`,
    [input.id, storeId],
  );
  if (!current[0]) throw new BizError("Produto não encontrado");
  const photo = input.photoChanged ? (input.photo?.trim() ?? "") : text(current[0].photo);
  if (input.photoChanged) assertPhoto(photo);
  const supplierId = cleanId(input.supplierId);
  if (supplierId) {
    const ok = await q(`select id from suppliers where id=$1 and store_id=$2`, [supplierId, storeId]);
    if (!ok[0]) throw new BizError("Fornecedor não encontrado");
  }
  const categoryId = await categoryIdFor(q, storeId, input.categoryId, input.newCategory);
  await q(
    `update products set name=$3, category_id=$4, brand=$5, description=$6, photo=$7, supplier_id=$8,
       sale_price_cents=$9, min_stock=$10, notes=$11, updated_at=now()
     where id=$1 and store_id=$2`,
    [
      input.id, storeId, input.name.trim(), categoryId, input.brand?.trim() ?? "", input.description?.trim() ?? "",
      photo, supplierId, input.salePriceCents, input.minStock ?? 0, input.notes?.trim() ?? "",
    ],
  );
  const old = num(current[0].sale_price_cents);
  if (old !== input.salePriceCents) {
    await q(
      `insert into product_price_history (id, store_id, product_id, old_cents, new_cents) values ($1,$2,$3,$4,$5)`,
      [nid(), storeId, input.id, old, input.salePriceCents],
    );
  }
  await audit(q, storeId, userId, "editar", "produto", input.id, input.name.trim());
  return { ok: true };
}

export async function setArchived(q: Q, storeId: string, userId: string, id: string, archived: boolean) {
  const res = await q(`update products set archived=$3, updated_at=now() where id=$1 and store_id=$2 returning id`, [
    id, storeId, archived,
  ]);
  if (!res[0]) throw new BizError("Produto não encontrado");
  await audit(q, storeId, userId, archived ? "arquivar" : "reativar", "produto", id, "");
  return { ok: true };
}

async function insertPurchase(q: Q, storeId: string, userId: string, input: PurIn) {
  const supplierId = cleanId(input.supplierId);
  if (supplierId) {
    const ok = await q(`select id from suppliers where id=$1 and store_id=$2`, [supplierId, storeId]);
    if (!ok[0]) throw new BizError("Fornecedor não encontrado");
  }
  for (const item of input.items) await requireActiveProduct(q, storeId, item.productId);
  const weights = input.items.map((i) => i.quantity * i.unitCostCents);
  const extra = (input.freightCents ?? 0) + (input.feesCents ?? 0) + (input.extraCents ?? 0);
  const shares = allocateByWeight(weights, extra);
  const id = nid();
  const number = await nextCode(q, storeId, "purchase", "C-");
  await q(
    `insert into purchases (id, store_id, number, supplier_id, purchased_at, expected_at, freight_cents, fees_cents, extra_cents, payment_method, status, notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id, storeId, number, supplierId, input.purchasedAt, input.expectedAt || null,
      input.freightCents ?? 0, input.feesCents ?? 0, input.extraCents ?? 0,
      input.paymentMethod?.trim() ?? "", input.status, input.notes?.trim() ?? "",
    ],
  );
  let total = 0;
  for (let i = 0; i < input.items.length; i += 1) {
    const item = input.items[i];
    const landed = item.quantity * item.unitCostCents + shares[i];
    total += landed;
    const lotId = nid();
    const planned = input.status === "planned" ? item.quantity : 0;
    const transit = input.status === "purchased" ? item.quantity : 0;
    await q(
      `insert into purchase_items (
         id, store_id, purchase_id, product_id, qty_original, unit_cost_cents, allocated_extra_cents, landed_total_cents,
         qty_planned, qty_transit, created_at
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, clock_timestamp())`,
      [lotId, storeId, id, item.productId, item.quantity, item.unitCostCents, shares[i], landed, planned, transit],
    );
    await move(
      q, storeId, item.productId, lotId,
      input.status === "planned" ? "purchase_planned" : "purchase_transit",
      item.quantity,
      input.status === "planned" ? "Compra planejada" : "Compra paga, aguardando entrega",
      number,
      input.purchasedAt,
    );
  }
  if (input.status === "purchased" && input.payNow && total > 0) {
    await q(
      `insert into payments (id, store_id, purchase_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'out',$4,$5,$6,'Pagamento da compra')`,
      [nid(), storeId, id, total, input.paymentMethod?.trim() ?? "", input.purchasedAt],
    );
  }
  await audit(q, storeId, userId, "criar", "compra", id, number);
  return { id, number, totalCents: total };
}

export async function createPurchase(q: Q, storeId: string, userId: string, input: PurIn) {
  return insertPurchase(q, storeId, userId, input);
}

export async function listPurchases(q: Q, storeId: string) {
  const rows = await q<Record<string, unknown>>(
    `select pu.id, pu.number, pu.purchased_at::text as purchased_at, pu.expected_at::text as expected_at,
       pu.status, pu.payment_method, coalesce(su.name,'') as supplier_name,
       coalesce(sum(i.landed_total_cents),0) as total,
       coalesce(sum(i.qty_transit),0) as transit,
       coalesce(sum(i.qty_unchecked),0) as unchecked,
       coalesce(sum(i.qty_planned),0) as planned
     from purchases pu
     left join suppliers su on su.id=pu.supplier_id
     left join purchase_items i on i.purchase_id=pu.id
     where pu.store_id=$1
     group by pu.id, su.name
     order by pu.purchased_at desc, pu.created_at desc
     limit 200`,
    [storeId],
  );
  return rows.map((r) => ({
    id: text(r.id),
    number: text(r.number),
    purchasedAt: text(r.purchased_at).slice(0, 10),
    expectedAt: r.expected_at ? text(r.expected_at).slice(0, 10) : null,
    status: text(r.status),
    paymentMethod: text(r.payment_method),
    supplierName: text(r.supplier_name),
    totalCents: num(r.total),
    transit: num(r.transit),
    unchecked: num(r.unchecked),
    planned: num(r.planned),
  }));
}

export async function getPurchase(q: Q, storeId: string, id: string) {
  const head = await q<Record<string, unknown>>(
    `select pu.*, coalesce(su.name,'') as supplier_name from purchases pu
     left join suppliers su on su.id=pu.supplier_id
     where pu.id=$1 and pu.store_id=$2`,
    [id, storeId],
  );
  if (!head[0]) throw new BizError("Compra não encontrada");
  const h = head[0];
  const items = await q<Record<string, unknown>>(
    `select i.id, i.product_id, p.name, p.sku, i.qty_original, i.unit_cost_cents, i.allocated_extra_cents, i.landed_total_cents,
       i.qty_planned, i.qty_transit, i.qty_unchecked, i.qty_available, i.qty_reserved, i.qty_sold, i.qty_defective, i.qty_cancelled
     from purchase_items i join products p on p.id=i.product_id
     where i.purchase_id=$1 and i.store_id=$2 order by p.name`,
    [id, storeId],
  );
  const payments = await q<Record<string, unknown>>(
    `select id, direction, amount_cents, method, paid_at::text as paid_at, notes
     from payments where purchase_id=$1 and store_id=$2 order by paid_at`,
    [id, storeId],
  );
  const paid = payments.reduce((acc, p) => acc + (text(p.direction) === "out" ? num(p.amount_cents) : -num(p.amount_cents)), 0);
  return {
    id,
    number: text(h.number),
    supplierId: h.supplier_id ? text(h.supplier_id) : null,
    supplierName: text(h.supplier_name),
    purchasedAt: text(h.purchased_at).slice(0, 10),
    expectedAt: h.expected_at ? text(h.expected_at).slice(0, 10) : null,
    receivedAt: h.received_at ? text(h.received_at).slice(0, 10) : null,
    freightCents: num(h.freight_cents),
    feesCents: num(h.fees_cents),
    extraCents: num(h.extra_cents),
    paymentMethod: text(h.payment_method),
    status: text(h.status),
    notes: text(h.notes),
    paidCents: paid,
    items: items.map((i) => ({
      id: text(i.id),
      productId: text(i.product_id),
      name: text(i.name),
      sku: text(i.sku),
      quantity: num(i.qty_original),
      unitCostCents: num(i.unit_cost_cents),
      extraCents: num(i.allocated_extra_cents),
      landedCents: num(i.landed_total_cents),
      planned: num(i.qty_planned),
      transit: num(i.qty_transit),
      unchecked: num(i.qty_unchecked),
      available: num(i.qty_available),
      reserved: num(i.qty_reserved),
      sold: num(i.qty_sold),
      defective: num(i.qty_defective),
      cancelled: num(i.qty_cancelled),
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

function purchaseUntouched(items: { planned: number; transit: number; unchecked: number; available: number; reserved: number; sold: number; defective: number; quantity: number; cancelled: number }[]) {
  return items.every((i) => i.unchecked + i.available + i.reserved + i.sold + i.defective === 0 && i.cancelled === 0 && (i.planned === i.quantity || i.transit === i.quantity));
}

export async function updatePurchase(q: Q, storeId: string, userId: string, input: PurUp) {
  const current = await getPurchase(q, storeId, input.id);
  if (!purchaseUntouched(current.items)) {
    throw new BizError("Esta compra já foi recebida ou movimentada. Não dá para reescrever os itens.");
  }
  if (current.payments.length) throw new BizError("Esta compra já tem pagamento. Cancele o pagamento antes de editar.");
  const ids = current.items.map((i) => i.id);
  for (const itemId of ids) {
    await q(`delete from stock_movements where purchase_item_id=$1 and store_id=$2`, [itemId, storeId]);
  }
  await q(`delete from purchase_items where purchase_id=$1 and store_id=$2`, [input.id, storeId]);
  await q(`delete from purchases where id=$1 and store_id=$2`, [input.id, storeId]);
  const made = await insertPurchase(q, storeId, userId, input);
  await audit(q, storeId, userId, "editar", "compra", made.id, `substituiu ${current.number}`);
  return made;
}

export async function promotePurchase(q: Q, storeId: string, userId: string, id: string, payNow: boolean) {
  const current = await getPurchase(q, storeId, id);
  if (current.status !== "planned") throw new BizError("Só uma compra planejada pode ser marcada como comprada");
  let total = 0;
  for (const item of current.items) {
    const lot = await lockLot(q, storeId, item.id);
    if (lot.qty_planned !== lot.qty_original) throw new BizError("Lote já movimentado");
    lot.qty_transit = lot.qty_planned;
    lot.qty_planned = 0;
    await saveLot(q, storeId, lot);
    total += lot.landed_total_cents;
    await move(q, storeId, lot.product_id, lot.id, "purchase_transit", lot.qty_transit, "Marcada como comprada", current.number, current.purchasedAt);
  }
  await refreshPurchase(q, storeId, id);
  if (payNow && total > 0) {
    await q(
      `insert into payments (id, store_id, purchase_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'out',$4,$5,$6,'Pagamento ao confirmar a compra')`,
      [nid(), storeId, id, total, current.paymentMethod, current.purchasedAt],
    );
  }
  await audit(q, storeId, userId, "comprar", "compra", id, current.number);
  return { ok: true };
}

export async function cancelPurchase(q: Q, storeId: string, userId: string, id: string) {
  const current = await getPurchase(q, storeId, id);
  if (current.status === "cancelled") throw new BizError("Compra já cancelada");
  if (!purchaseUntouched(current.items)) {
    throw new BizError("Só é possível cancelar compra que ainda não foi recebida");
  }
  for (const item of current.items) {
    const lot = await lockLot(q, storeId, item.id);
    const qty = lot.qty_planned + lot.qty_transit;
    lot.qty_cancelled = lot.qty_original;
    lot.qty_planned = 0;
    lot.qty_transit = 0;
    await saveLot(q, storeId, lot);
    await move(q, storeId, lot.product_id, lot.id, "purchase_cancel", qty, "Compra cancelada", current.number, current.purchasedAt);
  }
  if (current.paidCents > 0) {
    await q(
      `insert into payments (id, store_id, purchase_id, direction, amount_cents, method, paid_at, notes)
       values ($1,$2,$3,'in',$4,$5, current_date, 'Estorno de compra cancelada')`,
      [nid(), storeId, id, current.paidCents, current.paymentMethod],
    );
  }
  await refreshPurchase(q, storeId, id);
  await audit(q, storeId, userId, "cancelar", "compra", id, current.number);
  return { ok: true };
}

export async function receivePurchase(q: Q, storeId: string, userId: string, input: RecIn) {
  const current = await getPurchase(q, storeId, input.id);
  if (current.status === "cancelled" || current.status === "planned") {
    throw new BizError("Marque a compra como comprada antes de receber");
  }
  let any = false;
  for (const line of input.lines) {
    const lot = await lockLot(q, storeId, line.itemId);
    if (lot.purchase_id !== input.id) throw new BizError("Item não pertence a esta compra");
    if (line.quantity > lot.qty_transit) throw new BizError("Quantidade maior do que a que está em trânsito");
    lot.qty_transit -= line.quantity;
    lot.qty_unchecked += line.quantity;
    await saveLot(q, storeId, lot);
    await move(q, storeId, lot.product_id, lot.id, "receive", line.quantity, "Mercadoria recebida, aguardando conferência", current.number, input.receivedAt);
    any = true;
  }
  if (!any) throw new BizError("Informe o que chegou");
  await q(
    `update purchases set received_at=coalesce(received_at, $3) where id=$1 and store_id=$2`,
    [input.id, storeId, input.receivedAt],
  );
  await refreshPurchase(q, storeId, input.id);
  await audit(q, storeId, userId, "receber", "compra", input.id, current.number);
  return { ok: true };
}

export async function checkPurchase(q: Q, storeId: string, userId: string, input: CheckIn) {
  const current = await getPurchase(q, storeId, input.id);
  let any = false;
  for (const line of input.lines) {
    const ok = line.ok;
    const bad = line.defective;
    if (ok + bad === 0) continue;
    const lot = await lockLot(q, storeId, line.itemId);
    if (lot.purchase_id !== input.id) throw new BizError("Item não pertence a esta compra");
    if (ok + bad > lot.qty_unchecked) throw new BizError("Conferência maior do que o recebido");
    lot.qty_unchecked -= ok + bad;
    lot.qty_available += ok;
    lot.qty_defective += bad;
    await saveLot(q, storeId, lot);
    const today = input && current.receivedAt ? current.receivedAt : current.purchasedAt;
    if (ok > 0) await move(q, storeId, lot.product_id, lot.id, "check_in", ok, "Conferido e liberado para venda", current.number, today);
    if (bad > 0) await move(q, storeId, lot.product_id, lot.id, "defective", bad, "Defeito na conferência", current.number, today);
    any = true;
  }
  if (!any) throw new BizError("Informe as quantidades conferidas");
  await refreshPurchase(q, storeId, input.id);
  await audit(q, storeId, userId, "conferir", "compra", input.id, current.number);
  return { ok: true };
}

export { bearingOf };

export type Lot = {
  id: string;
  purchase_id: string;
  product_id: string;
  qty_original: number;
  unit_cost_cents: number;
  allocated_extra_cents: number;
  landed_total_cents: number;
  qty_planned: number;
  qty_transit: number;
  qty_unchecked: number;
  qty_available: number;
  qty_reserved: number;
  qty_sold: number;
  qty_defective: number;
  qty_cancelled: number;
  cost_consumed_cents: number;
  created_at: string;
  purchase_number: string;
};

export function num(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return 0;
}

export function text(v: unknown): string {
  return v == null ? "" : String(v);
}

export function dayOf(v: unknown): string {
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(v ?? "").slice(0, 10);
}

export function stamp(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v ?? "");
}

export const LOT_SQL = `id, purchase_id, product_id, qty_original, unit_cost_cents, allocated_extra_cents, landed_total_cents, qty_planned, qty_transit, qty_unchecked, qty_available, qty_reserved, qty_sold, qty_defective, qty_cancelled, cost_consumed_cents, created_at, (select number from purchases where purchases.id = purchase_items.purchase_id) as purchase_number`;

export function mapLot(r: Record<string, unknown>): Lot {
  return {
    id: text(r.id),
    purchase_id: text(r.purchase_id),
    product_id: text(r.product_id),
    qty_original: num(r.qty_original),
    unit_cost_cents: num(r.unit_cost_cents),
    allocated_extra_cents: num(r.allocated_extra_cents),
    landed_total_cents: num(r.landed_total_cents),
    qty_planned: num(r.qty_planned),
    qty_transit: num(r.qty_transit),
    qty_unchecked: num(r.qty_unchecked),
    qty_available: num(r.qty_available),
    qty_reserved: num(r.qty_reserved),
    qty_sold: num(r.qty_sold),
    qty_defective: num(r.qty_defective),
    qty_cancelled: num(r.qty_cancelled),
    cost_consumed_cents: num(r.cost_consumed_cents),
    created_at: stamp(r.created_at),
    purchase_number: text(r.purchase_number),
  };
}

export function bearingOf(l: Lot): number {
  return l.qty_transit + l.qty_unchecked + l.qty_available + l.qty_reserved + l.qty_defective;
}

export function lotBalanced(l: Lot): boolean {
  const sum =
    l.qty_planned +
    l.qty_transit +
    l.qty_unchecked +
    l.qty_available +
    l.qty_reserved +
    l.qty_sold +
    l.qty_defective +
    l.qty_cancelled;
  return (
    sum === l.qty_original &&
    l.cost_consumed_cents >= 0 &&
    l.cost_consumed_cents <= l.landed_total_cents &&
    l.qty_available >= 0 &&
    l.qty_reserved >= 0 &&
    l.qty_sold >= 0
  );
}

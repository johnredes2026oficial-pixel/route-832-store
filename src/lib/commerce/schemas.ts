import { z } from "zod";

const cents = z.number().int().min(0).max(100_000_000_00);
const qty = z.number().int().min(1).max(1_000_000);
const qty0 = z.number().int().min(0).max(1_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const id = z.string().min(8).max(80);
const optId = z.string().min(8).max(80).nullable().optional();
const name = z.string().trim().min(1, "Informe o nome").max(160);
const note = (max: number) => z.string().trim().max(max).optional();

export const IdInput = z.object({ id });

export const CreateCategory = z.object({ name: z.string().trim().min(1).max(80) });

export const SupplierInput = z.object({
  name,
  contact: note(160),
  whatsapp: note(40),
  city: note(80),
  notes: note(2000),
});
export const UpdateSupplier = SupplierInput.extend({ id });

export const CreateCustomer = z.object({
  name,
  phone: note(40),
  notes: note(1000),
});

export const LotInput = z.object({
  quantity: qty,
  unitCostCents: cents,
  status: z.enum(["planned", "purchased"]),
  purchasedAt: day,
  expectedAt: day.nullable().optional(),
  freightCents: cents.optional(),
  feesCents: cents.optional(),
  extraCents: cents.optional(),
  paymentMethod: note(40),
  payNow: z.boolean().optional(),
  supplierId: optId,
  notes: note(1000),
});

export const CreateProduct = z.object({
  name,
  categoryId: optId,
  newCategory: z.string().trim().max(80).optional(),
  brand: note(80),
  description: note(4000),
  photo: z.string().max(500_000).optional(),
  supplierId: optId,
  salePriceCents: cents,
  minStock: qty0.optional(),
  notes: note(2000),
  lot: LotInput.optional(),
});

export const UpdateProduct = z.object({
  id,
  name,
  categoryId: optId,
  newCategory: z.string().trim().max(80).optional(),
  brand: note(80),
  description: note(4000),
  photo: z.string().max(500_000).optional(),
  photoChanged: z.boolean(),
  supplierId: optId,
  salePriceCents: cents,
  minStock: qty0.optional(),
  notes: note(2000),
});

export const ArchiveProduct = z.object({ id, archived: z.boolean() });

export const ListProducts = z.object({
  q: z.string().trim().max(80).optional(),
  archived: z.boolean().optional(),
});

const PurchaseLine = z.object({
  productId: id,
  quantity: qty,
  unitCostCents: cents,
});

export const CreatePurchase = z.object({
  supplierId: optId,
  purchasedAt: day,
  expectedAt: day.nullable().optional(),
  freightCents: cents.optional(),
  feesCents: cents.optional(),
  extraCents: cents.optional(),
  paymentMethod: note(40),
  status: z.enum(["planned", "purchased"]),
  payNow: z.boolean().optional(),
  notes: note(2000),
  items: z.array(PurchaseLine).min(1, "Inclua ao menos um produto").max(40),
});
export const UpdatePurchase = CreatePurchase.extend({ id });

export const ReceivePurchase = z.object({
  id,
  receivedAt: day,
  lines: z.array(z.object({ itemId: id, quantity: qty })).min(1),
});

export const CheckPurchase = z.object({
  id,
  lines: z.array(z.object({ itemId: id, ok: qty0, defective: qty0 })).min(1),
});

export const PromotePurchase = z.object({ id, payNow: z.boolean().optional() });

export const ReserveInput = z.object({
  productId: id,
  quantity: qty,
  customerName: note(160),
  notes: note(500),
});

export const ConvertReservation = z.object({
  reservationId: id,
  soldAt: day,
  unitPriceCents: cents,
  discountCents: cents.optional(),
  feesCents: cents.optional(),
  deliveryCents: cents.optional(),
  paymentMethod: note(40),
  payNow: z.boolean(),
  notes: note(500),
});

export const SaleLine = z.object({
  productId: id,
  quantity: qty,
  unitPriceCents: cents,
  discountCents: cents.optional(),
});

export const CreateSale = z.object({
  customerId: optId,
  customerName: note(160),
  soldAt: day,
  paymentMethod: note(40),
  discountCents: cents.optional(),
  feesCents: cents.optional(),
  deliveryCents: cents.optional(),
  notes: note(2000),
  payNow: z.boolean(),
  paidCents: cents.optional(),
  items: z.array(SaleLine).min(1, "Inclua ao menos um produto").max(40),
});

export const ReturnSale = z.object({
  saleId: id,
  returnedAt: day,
  refundCents: cents.optional(),
  items: z
    .array(
      z.object({
        saleItemId: id,
        quantity: qty,
        destination: z.enum(["available", "defective"]),
      }),
    )
    .min(1),
});

export const AddPayment = z
  .object({
    saleId: id.optional(),
    purchaseId: id.optional(),
    direction: z.enum(["in", "out"]),
    amountCents: z.number().int().min(1).max(100_000_000_00),
    method: note(40),
    paidAt: day,
    notes: note(500),
  })
  .refine((v) => Boolean(v.saleId) !== Boolean(v.purchaseId), "Informe a venda ou a compra");

export const CreateExpense = z.object({
  category: z.enum(["embalagem", "taxa", "frete", "operacional", "marketing", "outro"]),
  description: name,
  amountCents: z.number().int().min(1).max(100_000_000_00),
  spentAt: day,
  notes: note(1000),
  paid: z.boolean(),
  method: note(40),
});

export const RangeInput = z
  .object({ from: day, to: day })
  .refine((v) => v.from <= v.to, "A data inicial é depois da final");

export const ReportQuery = z
  .object({
    from: day,
    to: day,
    kind: z.enum([
      "estoque",
      "comprados",
      "transito",
      "vendidos",
      "compras",
      "vendas",
      "lucro",
      "mais_vendidos",
      "sem_movimento",
      "despesas",
      "investimento",
    ]),
  })
  .refine((v) => v.from <= v.to, "A data inicial é depois da final");

export const MarkDefective = z.object({
  productId: id,
  quantity: qty,
  reason: note(300),
});

export const StoreSettings = z.object({
  name,
  city: note(80),
});

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Dados inválidos");
  return r.data;
}

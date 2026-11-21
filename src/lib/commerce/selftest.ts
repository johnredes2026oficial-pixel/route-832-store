import { BizError } from "./errors.ts";
import { dashboard } from "./insights.ts";
import { checkPurchase, createCategory, createProduct, createPurchase, createSupplier, listProducts, receivePurchase } from "./ops.ts";
import type { Q } from "./query.ts";
import { num, text } from "./rows.ts";
import {
  cancelReservation,
  cancelSale,
  createExpense,
  createReservation,
  createSale,
  markDefective,
  returnSale,
} from "./stock.ts";

const DAY = "2026-11-15";
const FROM = "2026-11-01";
const TO = "2026-11-30";

async function fails(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (e) {
    if (e instanceof BizError) return;
    throw e;
  }
  throw new BizError("A operação deveria ter sido bloqueada");
}

function assertEq(actual: number, expected: number, label: string) {
  if (actual !== expected) throw new BizError(`${label}: esperado ${expected}, veio ${actual}`);
}

/** Full stock, cash and profit scenario. Throws if an invariant breaks. */
export async function runScenario(q: Q, userId: string, existingStoreId?: string): Promise<string[]> {
  const storeId = existingStoreId ?? (await (await import("./ops.ts")).ensureStore(q, userId));
  const supplier = await createSupplier(q, storeId, userId, { name: "Fornecedor teste" });
  const category = await createCategory(q, storeId, userId, { name: "Teste" });
  const product = await createProduct(q, storeId, userId, {
    name: "__integrity_item__",
    categoryId: category.id,
    supplierId: supplier.id,
    salePriceCents: 2500,
    minStock: 1,
    brand: "Rota",
  });
  const purchaseA = await createPurchase(q, storeId, userId, {
    supplierId: supplier.id,
    purchasedAt: DAY,
    status: "purchased",
    payNow: false,
    freightCents: 0,
    items: [{ productId: product.id, quantity: 4, unitCostCents: 1000 }],
  });
  const purchaseB = await createPurchase(q, storeId, userId, {
    supplierId: supplier.id,
    purchasedAt: DAY,
    status: "purchased",
    payNow: false,
    freightCents: 100,
    items: [{ productId: product.id, quantity: 2, unitCostCents: 2500 }],
  });

  const saleTry = () =>
    createSale(q, storeId, userId, {
      soldAt: DAY,
      payNow: true,
      items: [{ productId: product.id, quantity: 1, unitPriceCents: 2500 }],
    });
  await fails(saleTry);

  const lots = await q<Record<string, unknown>>(
    `select id, purchase_id, qty_original, unit_cost_cents from purchase_items where store_id=$1 order by unit_cost_cents`,
    [storeId],
  );
  const lotA = lots.find((l) => text(l.purchase_id) === purchaseA.id);
  const lotB = lots.find((l) => text(l.purchase_id) === purchaseB.id);
  if (!lotA || !lotB) throw new BizError("Lotes não criados");

  await receivePurchase(q, storeId, userId, {
    id: purchaseA.id,
    receivedAt: DAY,
    lines: [{ itemId: text(lotA.id), quantity: num(lotA.qty_original) }],
  });
  await receivePurchase(q, storeId, userId, {
    id: purchaseB.id,
    receivedAt: DAY,
    lines: [{ itemId: text(lotB.id), quantity: num(lotB.qty_original) }],
  });
  await fails(saleTry);

  await checkPurchase(q, storeId, userId, {
    id: purchaseA.id,
    lines: [{ itemId: text(lotA.id), ok: 4, defective: 0 }],
  });
  await checkPurchase(q, storeId, userId, {
    id: purchaseB.id,
    lines: [{ itemId: text(lotB.id), ok: 2, defective: 0 }],
  });

  const listed = await listProducts(q, storeId, {});
  const row = listed.find((p) => p.id === product.id);
  if (!row || row.avgCostCents !== 1517) throw new BizError(`Custo médio: ${row?.avgCostCents}`);
  assertEq(row.available, 6, "disponível após conferência");

  const sale = await createSale(q, storeId, userId, {
    soldAt: DAY,
    payNow: true,
    paymentMethod: "Pix",
    feesCents: 100,
    deliveryCents: 50,
    items: [{ productId: product.id, quantity: 5, unitPriceCents: 2500 }],
  });
  assertEq(sale.revenueCents, 12500, "receita da venda");
  assertEq(sale.cogsCents, 6550, "CMV FIFO");
  assertEq(sale.netCents, 5800, "lucro da venda");

  await fails(() =>
    createSale(q, storeId, userId, {
      soldAt: DAY,
      payNow: true,
      items: [{ productId: product.id, quantity: 2, unitPriceCents: 2500 }],
    }),
  );

  const reservation = await createReservation(q, storeId, userId, { productId: product.id, quantity: 1, customerName: "Cliente" });
  await fails(saleTry);
  await cancelReservation(q, storeId, userId, reservation.id);

  const small = sale.items.find((i) => i.quantity === 1);
  if (!small) throw new BizError("Fatia FIFO do segundo lote não encontrada");
  await returnSale(q, storeId, userId, {
    saleId: sale.id,
    returnedAt: DAY,
    items: [{ saleItemId: small.id, quantity: 1, destination: "available" }],
  });
  await markDefective(q, storeId, userId, { productId: product.id, quantity: 1, reason: "Costura" });

  const second = await createSale(q, storeId, userId, {
    soldAt: DAY,
    payNow: false,
    items: [{ productId: product.id, quantity: 1, unitPriceCents: 2500 }],
  });
  if (!second.warnings.length) throw new BizError("Venda abaixo do custo deveria alertar");

  await createExpense(q, storeId, userId, {
    category: "embalagem",
    description: "Sacola",
    amountCents: 200,
    spentAt: DAY,
    paid: true,
  });

  const mid = await dashboard(q, storeId, FROM, TO);
  assertEq(mid.period.revenueCents, 12500, "receita do período");
  assertEq(mid.period.cogsCents, 6550, "CMV do período");
  assertEq(mid.period.netCents, 5600, "lucro líquido");
  assertEq(mid.period.cashInCents, 12500, "caixa entrada");
  assertEq(mid.period.cashOutCents, 200, "caixa saída");
  assertEq(mid.snapshot.investmentCents, 9100, "investimento");
  assertEq(mid.snapshot.unitsAvailable, 0, "disponível no meio");
  assertEq(mid.snapshot.unitsDefective, 1, "defeito");
  assertEq(mid.snapshot.stockCostCents, 2550, "estoque ao custo");

  await cancelSale(q, storeId, userId, second.id);
  const end = await dashboard(q, storeId, FROM, TO);
  assertEq(end.period.revenueCents, 10000, "receita após cancelar");
  assertEq(end.period.cogsCents, 4000, "CMV após cancelar");
  assertEq(end.period.netCents, 5650, "lucro após cancelar");
  assertEq(end.snapshot.unitsAvailable, 1, "disponível final");
  assertEq(end.snapshot.potentialCents, 2500, "potencial");
  assertEq(end.snapshot.stockCostCents, 5100, "custo final");
  assertEq(end.period.cashInCents, 12500, "caixa não conta venda a prazo");

  return [
    "Compra em trânsito não entrou no estoque vendável",
    "Recebido sem conferência não foi vendido",
    "FIFO e frete rateado bateram o CMV",
    "Estoque negativo foi bloqueado",
    "Reserva segurou a unidade e o cancelamento devolveu",
    "Devolução, defeito e venda a prazo separados do caixa",
    "Lucro líquido e valor de estoque fecharam em centavos",
  ];
}

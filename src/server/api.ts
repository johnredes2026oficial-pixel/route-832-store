import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Q } from "@/lib/commerce/query";
import {
  AddPayment,
  ArchiveProduct,
  CheckPurchase,
  ConvertReservation,
  CreateCategory,
  CreateCustomer,
  CreateExpense,
  CreateProduct,
  CreatePurchase,
  CreateSale,
  IdInput,
  ListProducts,
  MarkDefective,
  PromotePurchase,
  RangeInput,
  ReceivePurchase,
  ReportQuery,
  ReserveInput,
  ReturnSale,
  StoreSettings,
  SupplierInput,
  UpdateProduct,
  UpdatePurchase,
  UpdateSupplier,
  parseInput,
} from "@/lib/commerce/schemas";

const Empty = z.object({});

async function run<T>(userId: string, fn: (q: Q, storeId: string, userId: string) => Promise<T>, rollback = false) {
  const { withTx } = await import("./tx");
  const { ensureStore } = await import("../lib/commerce/ops");
  return withTx(async (q) => fn(q, await ensureStore(q, userId), userId), { rollback });
}

export const listCategories = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listCategories: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const createCategory = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CreateCategory, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createCategory: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const deleteCategory = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { deleteCategory: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data.id));
});

export const listSuppliers = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listSuppliers: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const createSupplier = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(SupplierInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createSupplier: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const updateSupplier = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(UpdateSupplier, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { updateSupplier: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const deleteSupplier = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { deleteSupplier: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data.id));
});

export const supplierDetail = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { supplierDetail: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data.id));
});

export const listCustomers = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listCustomers: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const createCustomer = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CreateCustomer, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createCustomer: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data));
});

export const listProducts = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ListProducts, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { listProducts: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data));
});

export const getProduct = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { getProduct: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data.id));
});

export const saveProduct = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CreateProduct, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createProduct } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => createProduct(q, storeId, userId, data));
});

export const editProduct = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(UpdateProduct, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { updateProduct } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => updateProduct(q, storeId, userId, data));
});

export const archiveProduct = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ArchiveProduct, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { setArchived } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => setArchived(q, storeId, userId, data.id, data.archived));
});

export const listPurchases = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listPurchases: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const getPurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { getPurchase: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId) => op(q, storeId, data.id));
});

export const savePurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CreatePurchase, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createPurchase } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => createPurchase(q, storeId, userId, data));
});

export const editPurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(UpdatePurchase, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { updatePurchase } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => updatePurchase(q, storeId, userId, data));
});

export const promotePurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(PromotePurchase, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { promotePurchase: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data.id, Boolean(data.payNow)));
});

export const cancelPurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { cancelPurchase: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data.id));
});

export const receivePurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ReceivePurchase, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { receivePurchase: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const checkPurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CheckPurchase, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { checkPurchase: op } = await import("../lib/commerce/ops");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const stockOverview = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { stockOverview: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const markDefective = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(MarkDefective, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { markDefective: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const listReservations = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listReservations: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const saveReservation = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ReserveInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createReservation } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => createReservation(q, storeId, userId, data));
});

export const cancelReservation = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { cancelReservation: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data.id));
});

export const convertReservation = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ConvertReservation, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { convertReservation: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const listSales = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listSales: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const getSale = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { getSale: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId) => op(q, storeId, data.id));
});

export const saveSale = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CreateSale, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createSale } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => createSale(q, storeId, userId, data));
});

export const cancelSale = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { cancelSale: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data.id));
});

export const returnSale = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ReturnSale, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { returnSale: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => op(q, storeId, userId, data));
});

export const listPayments = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listPayments: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const savePayment = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(AddPayment, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { addPayment } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => addPayment(q, storeId, userId, data));
});

export const removePayment = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { deletePayment } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => deletePayment(q, storeId, userId, data.id));
});

export const listExpenses = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listExpenses: op } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId) => op(q, storeId));
});

export const saveExpense = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(CreateExpense, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { createExpense } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => createExpense(q, storeId, userId, data));
});

export const removeExpense = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(IdInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { deleteExpense } = await import("../lib/commerce/stock");
  return run(context.userId, (q, storeId, userId) => deleteExpense(q, storeId, userId, data.id));
});

export const loadDashboard = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(RangeInput, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { dashboard } = await import("../lib/commerce/insights");
  return run(context.userId, (q, storeId) => dashboard(q, storeId, data.from, data.to));
});

export const loadReport = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(ReportQuery, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { buildReport } = await import("../lib/commerce/insights");
  return run(context.userId, (q, storeId) => buildReport(q, storeId, data.kind, data.from, data.to));
});

export const loadSettings = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { getSettings } = await import("../lib/commerce/insights");
  return run(context.userId, (q, storeId) => getSettings(q, storeId));
});

export const saveSettings = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(StoreSettings, input))
  .middleware([authMiddleware])
  .handler(async ({ data, context }) => {
  const { updateSettings } = await import("../lib/commerce/insights");
  return run(context.userId, (q, storeId) => updateSettings(q, storeId, data.name, data.city ?? ""));
});

export const loadAudit = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { listAudit } = await import("../lib/commerce/insights");
  return run(context.userId, (q, storeId) => listAudit(q, storeId));
});

export const runIntegrity = createServerFn({ method: "POST" })
  .validator((input: unknown) => parseInput(Empty, input))
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
  const { runScenario } = await import("../lib/commerce/selftest");
  return run(context.userId, (q, storeId, userId) => runScenario(q, userId, storeId), true);
});

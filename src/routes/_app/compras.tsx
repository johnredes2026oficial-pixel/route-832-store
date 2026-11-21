import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Badge, Button, Empty, Field, Modal, Money, MoneyField, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { PAYMENT_METHODS, PURCHASE_STATUS } from "@/lib/commerce/labels";
import { formatBRL, formatDateBR } from "@/lib/commerce/money";
import { todayISO } from "@/lib/period";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  cancelPurchase,
  checkPurchase,
  getPurchase,
  listProducts,
  listPurchases,
  listSuppliers,
  promotePurchase,
  receivePurchase,
  savePayment,
  savePurchase,
} from "@/server/api";

export const Route = createFileRoute("/_app/compras")({ component: PurchasesPage });

type Line = { productId: string; quantity: number; unitCostCents: number };

function PurchasesPage() {
  const { user } = useCurrentUserState();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["purchases", user?.id], queryFn: () => listPurchases({ data: {} }), enabled: Boolean(user) });
  return (
    <div>
      <PageTitle title="Compras" action={<Button onClick={() => setOpen(true)}>Nova</Button>} />
      <p className="mb-3 text-sm text-metal">Comprar não libera venda. Receba e depois confira. Cada lote guarda o próprio custo.</p>
      <QueryState loading={query.isLoading} error={query.error}>
        {query.data?.length === 0 ? <Empty title="Sem compras" body="Registre a primeira aquisição quando ela existir." /> : (
          <ul className="space-y-2">
            {query.data?.map((item) => (
              <li key={item.id}>
                <button type="button" className="w-full rounded-xl border border-line bg-raised p-3 text-left" onClick={() => setCurrent(item.id)}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{item.number}</p>
                      <p className="text-xs text-metal">{formatDateBR(item.purchasedAt)}{item.supplierName ? ` · ${item.supplierName}` : ""}</p>
                    </div>
                    <Badge>{PURCHASE_STATUS[item.status] ?? item.status}</Badge>
                  </div>
                  <p className="mt-2 text-sm"><Money cents={item.totalCents} /> · trânsito {item.transit} · conferir {item.unchecked}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {open ? <NewPurchase onClose={() => setOpen(false)} /> : null}
      {current ? <PurchaseDetail id={current} onClose={() => setCurrent(null)} /> : null}
    </div>
  );
}

function NewPurchase({ onClose }: { onClose: () => void }) {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const products = useQuery({ queryKey: ["products", user?.id, "", false], queryFn: () => listProducts({ data: {} }), enabled: Boolean(user) });
  const suppliers = useQuery({ queryKey: ["suppliers", user?.id], queryFn: () => listSuppliers({ data: {} }), enabled: Boolean(user) });
  const [supplierId, setSupplierId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [expected, setExpected] = useState("");
  const [status, setStatus] = useState<"planned" | "purchased">("purchased");
  const [freight, setFreight] = useState(0);
  const [fees, setFees] = useState(0);
  const [extra, setExtra] = useState(0);
  const [method, setMethod] = useState("Pix");
  const [payNow, setPayNow] = useState(false);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: 1, unitCostCents: 0 }]);

  return (
    <Modal title="Nova compra" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        void save(async () => {
          await savePurchase({
            data: {
              supplierId: supplierId || null,
              purchasedAt: date,
              expectedAt: expected || null,
              status,
              freightCents: freight,
              feesCents: fees,
              extraCents: extra,
              paymentMethod: method,
              payNow,
              notes,
              items: lines.filter((l) => l.productId),
            },
          });
          onClose();
        }, "Compra registrada");
      }}>
        <Field label="Fornecedor">
          <select className={control} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Sem fornecedor</option>
            {suppliers.data?.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.name)}</option>)}
          </select>
        </Field>
        <Field label="Situação">
          <select className={control} value={status} onChange={(e) => setStatus(e.target.value as "planned" | "purchased")}>
            <option value="planned">Planejada</option>
            <option value="purchased">Comprada, em trânsito</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Data"><input className={control} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Previsão"><input className={control} type="date" value={expected} onChange={(e) => setExpected(e.target.value)} /></Field>
          <MoneyField label="Frete" value={freight} onChange={setFreight} />
          <MoneyField label="Taxas" value={fees} onChange={setFees} />
          <MoneyField label="Outras despesas" value={extra} onChange={setExtra} />
          <Field label="Pagamento">
            <select className={control} value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </Field>
        </div>
        {lines.map((line, index) => (
          <div key={index} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2">
            <Field label="Produto">
              <select className={control} required value={line.productId} onChange={(e) => setLines(lines.map((l, i) => i === index ? { ...l, productId: e.target.value } : l))}>
                <option value="">Escolher</option>
                {products.data?.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Qtd"><input className={control} type="number" min={1} value={line.quantity} onChange={(e) => setLines(lines.map((l, i) => i === index ? { ...l, quantity: Number(e.target.value) } : l))} /></Field>
            <MoneyField label="Custo unitário" value={line.unitCostCents} onChange={(unitCostCents) => setLines(lines.map((l, i) => i === index ? { ...l, unitCostCents } : l))} />
          </div>
        ))}
        <Button tone="ghost" onClick={() => setLines([...lines, { productId: "", quantity: 1, unitCostCents: 0 }])}>Adicionar produto</Button>
        {status === "purchased" ? (
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> Registrar saída do caixa agora</label>
        ) : null}
        <Field label="Observações"><textarea className={control} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Salvando…" : "Salvar compra"}</Button>
      </form>
    </Modal>
  );
}

function PurchaseDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const query = useQuery({ queryKey: ["purchase", user?.id, id], queryFn: () => getPurchase({ data: { id } }), enabled: Boolean(user) });
  const item = query.data;
  const [receivedAt, setReceivedAt] = useState(todayISO());
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [pay, setPay] = useState(0);
  if (!item) return <Modal title="Compra" onClose={onClose}><QueryState loading={query.isLoading} error={query.error}>{null}</QueryState></Modal>;
  const due = item.items.reduce((a, i) => a + (i.cancelled ? 0 : i.landedCents), 0) - item.paidCents;
  return (
    <Modal title={item.number} onClose={onClose}>
      <p className="text-sm text-metal">{formatDateBR(item.purchasedAt)} · {PURCHASE_STATUS[item.status] ?? item.status}</p>
      <p className="mt-1 text-sm">Pago <Money cents={item.paidCents} /> · em aberto <Money cents={Math.max(0, due)} /></p>
      <ul className="mt-3 space-y-2 text-sm">
        {item.items.map((line) => (
          <li key={line.id} className="rounded-lg border border-line p-2">
            <p className="font-semibold">{line.name}</p>
            <p className="text-metal">{line.quantity} × {formatDateBR(item.purchasedAt)} · {formatBRL(line.unitCostCents)} · lote {formatBRL(line.landedCents)}</p>
            <p>Trânsito {line.transit} · conferir {line.unchecked} · disponível {line.available}</p>
            {line.transit > 0 ? (
              <Field label="Receber agora">
                <input className={control} inputMode="numeric" value={amounts[`r-${line.id}`] ?? ""} placeholder={String(line.transit)} onChange={(e) => setAmounts({ ...amounts, [`r-${line.id}`]: e.target.value })} />
              </Field>
            ) : null}
            {line.unchecked > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Liberar"><input className={control} inputMode="numeric" value={amounts[`o-${line.id}`] ?? ""} onChange={(e) => setAmounts({ ...amounts, [`o-${line.id}`]: e.target.value })} /></Field>
                <Field label="Defeito"><input className={control} inputMode="numeric" value={amounts[`d-${line.id}`] ?? ""} onChange={(e) => setAmounts({ ...amounts, [`d-${line.id}`]: e.target.value })} /></Field>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-2">
        {item.status === "planned" ? <Button className="w-full" disabled={busy} onClick={() => void save(() => promotePurchase({ data: { id, payNow: true } }), "Compra confirmada")}>Marcar como comprada e paga</Button> : null}
        {item.items.some((l) => l.transit > 0) ? (
          <>
            <Field label="Data do recebimento"><input className={control} type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} /></Field>
            <Button className="w-full" disabled={busy} onClick={() => void save(() => receivePurchase({
              data: {
                id,
                receivedAt,
                lines: item.items.flatMap((l) => {
                  const qty = Number(amounts[`r-${l.id}`] || 0);
                  return qty > 0 ? [{ itemId: l.id, quantity: qty }] : [];
                }),
              },
            }), "Recebimento registrado")}>Registrar recebimento</Button>
          </>
        ) : null}
        {item.items.some((l) => l.unchecked > 0) ? (
          <Button className="w-full" disabled={busy} onClick={() => void save(() => checkPurchase({
            data: {
              id,
              lines: item.items.map((l) => ({ itemId: l.id, ok: Number(amounts[`o-${l.id}`] || 0), defective: Number(amounts[`d-${l.id}`] || 0) })).filter((l) => l.ok + l.defective > 0),
            },
          }), "Conferência lançada")}>Conferir e liberar</Button>
        ) : null}
        {due > 0 && item.status !== "planned" && item.status !== "cancelled" ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <MoneyField label="Pagar agora" value={pay} onChange={setPay} />
            <Button className="self-end" disabled={busy || pay <= 0} onClick={() => void save(() => savePayment({ data: { purchaseId: id, direction: "out", amountCents: pay, paidAt: todayISO(), method: item.paymentMethod || "Pix" } }), "Pagamento lançado")}>Pagar</Button>
          </div>
        ) : null}
        {item.status === "planned" || item.status === "purchased" ? (
          <Button tone="danger" disabled={busy} onClick={() => void save(async () => { await cancelPurchase({ data: { id } }); onClose(); }, "Compra cancelada")}>Cancelar compra</Button>
        ) : null}
      </div>
    </Modal>
  );
}


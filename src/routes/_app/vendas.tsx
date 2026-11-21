import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Empty, Field, Modal, Money, MoneyField, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { PAYMENT_METHODS } from "@/lib/commerce/labels";
import { formatDateBR } from "@/lib/commerce/money";
import { todayISO } from "@/lib/period";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cancelSale, getSale, listCustomers, listProducts, listSales, returnSale, savePayment, saveSale } from "@/server/api";

export const Route = createFileRoute("/_app/vendas")({ component: SalesPage });

type Line = { productId: string; quantity: number; unitPriceCents: number; discountCents: number };

function SalesPage() {
  const { user } = useCurrentUserState();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["sales", user?.id], queryFn: () => listSales({ data: {} }), enabled: Boolean(user) });
  return (
    <div>
      <PageTitle title="Vendas" action={<Button onClick={() => setOpen(true)}>Nova</Button>} />
      <p className="mb-3 text-sm text-metal">A baixa só acontece na confirmação, e nunca deixa estoque negativo. O lucro usa o custo do lote, do mais antigo para o mais novo.</p>
      <QueryState loading={query.isLoading} error={query.error}>
        {query.data?.length === 0 ? <Empty title="Sem vendas" body="Quando vender um produto disponível, o pedido aparece aqui." /> : (
          <ul className="space-y-2">
            {query.data?.map((sale) => (
              <li key={sale.id}>
                <button type="button" className="w-full rounded-xl border border-line bg-raised p-3 text-left" onClick={() => setCurrent(sale.id)}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{sale.number}</p>
                      <p className="text-xs text-metal">{formatDateBR(sale.soldAt)}{sale.customerName ? ` · ${sale.customerName}` : ""}</p>
                    </div>
                    <Badge>{sale.status === "cancelled" ? "Cancelada" : sale.paidCents >= sale.dueCents && sale.dueCents > 0 ? "Paga" : sale.paidCents > 0 ? "Parcial" : "A receber"}</Badge>
                  </div>
                  <p className="mt-2 text-sm">Receita <Money cents={sale.revenueCents} /> · lucro <Money cents={sale.netCents} /> · recebido <Money cents={sale.paidCents} /></p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {open ? <NewSale onClose={() => setOpen(false)} /> : null}
      {current ? <SaleDetail id={current} onClose={() => setCurrent(null)} /> : null}
    </div>
  );
}

function NewSale({ onClose }: { onClose: () => void }) {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const products = useQuery({ queryKey: ["products", user?.id, "", false], queryFn: () => listProducts({ data: {} }), enabled: Boolean(user) });
  const customers = useQuery({ queryKey: ["customers", user?.id], queryFn: () => listCustomers({ data: {} }), enabled: Boolean(user) });
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState("Pix");
  const [discount, setDiscount] = useState(0);
  const [fees, setFees] = useState(0);
  const [delivery, setDelivery] = useState(0);
  const [notes, setNotes] = useState("");
  const [payNow, setPayNow] = useState(true);
  const [paid, setPaid] = useState(0);
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: 1, unitPriceCents: 0, discountCents: 0 }]);
  const stock = products.data?.filter((p) => !p.archived && p.available > 0) ?? [];

  return (
    <Modal title="Nova venda" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        void save(async () => {
          const result = await saveSale({
            data: {
              customerId: customerId || null,
              customerName,
              soldAt: date,
              paymentMethod: method,
              discountCents: discount,
              feesCents: fees,
              deliveryCents: delivery,
              notes,
              payNow,
              paidCents: payNow ? paid || undefined : paid || undefined,
              items: lines.filter((l) => l.productId),
            },
          });
          if (result.warnings[0]) toast.warning(result.warnings[0]);
          onClose();
        }, "Venda confirmada");
      }}>
        <Field label="Cliente cadastrado">
          <select className={control} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Nenhum</option>
            {customers.data?.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
          </select>
        </Field>
        {!customerId ? <Field label="Ou nome do cliente"><input className={control} value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field> : null}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Data"><input className={control} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Pagamento">
            <select className={control} value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select>
          </Field>
          <MoneyField label="Desconto do pedido" value={discount} onChange={setDiscount} />
          <MoneyField label="Taxa" value={fees} onChange={setFees} />
          <MoneyField label="Entrega" value={delivery} onChange={setDelivery} />
        </div>
        {lines.map((line, index) => (
          <div key={index} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2">
            <Field label="Produto">
              <select className={control} required value={line.productId} onChange={(e) => {
                const product = stock.find((p) => p.id === e.target.value);
                setLines(lines.map((l, i) => i === index ? { ...l, productId: e.target.value, unitPriceCents: product?.salePriceCents ?? l.unitPriceCents } : l));
              }}>
                <option value="">Escolher</option>
                {stock.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.available})</option>)}
              </select>
            </Field>
            <Field label="Qtd"><input className={control} type="number" min={1} value={line.quantity} onChange={(e) => setLines(lines.map((l, i) => i === index ? { ...l, quantity: Number(e.target.value) } : l))} /></Field>
            <MoneyField label="Preço unitário" value={line.unitPriceCents} onChange={(unitPriceCents) => setLines(lines.map((l, i) => i === index ? { ...l, unitPriceCents } : l))} />
            <MoneyField label="Desconto do item" value={line.discountCents} onChange={(discountCents) => setLines(lines.map((l, i) => i === index ? { ...l, discountCents } : l))} />
          </div>
        ))}
        <Button tone="ghost" onClick={() => setLines([...lines, { productId: "", quantity: 1, unitPriceCents: 0, discountCents: 0 }])}>Adicionar item</Button>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> Recebido agora. Desmarcado fica a prazo.</label>
        <MoneyField label="Valor recebido agora (vazio = total, se marcado)" value={paid} onChange={setPaid} />
        <Field label="Observações"><textarea className={control} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Button type="submit" disabled={busy || stock.length === 0} className="w-full">{stock.length === 0 ? "Nada disponível para vender" : busy ? "Salvando…" : "Confirmar venda"}</Button>
      </form>
    </Modal>
  );
}

function SaleDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const query = useQuery({ queryKey: ["sale", user?.id, id], queryFn: () => getSale({ data: { id } }), enabled: Boolean(user) });
  const sale = query.data;
  const [pay, setPay] = useState(0);
  const [refund, setRefund] = useState(0);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [dest, setDest] = useState<Record<string, "available" | "defective">>({});
  if (!sale) return <Modal title="Venda" onClose={onClose}><QueryState loading={query.isLoading} error={query.error}>{null}</QueryState></Modal>;
  const revenue = sale.items.reduce((a, i) => a + i.revenueCents - i.revenueReturnedCents, 0);
  const cogs = sale.items.reduce((a, i) => a + i.cogsCents - i.cogsReturnedCents, 0);
  const paid = sale.payments.reduce((a, p) => a + (p.direction === "in" ? p.amountCents : -p.amountCents), 0);
  return (
    <Modal title={sale.number} onClose={onClose}>
      <p className="text-sm text-metal">{formatDateBR(sale.soldAt)} · {sale.customerName || "Sem cliente"} · {sale.status === "cancelled" ? "Cancelada" : "Confirmada"}</p>
      <p className="mt-2 text-sm">Receita <Money cents={revenue} /> · CMV <Money cents={cogs} /> · bruto <Money cents={revenue - cogs} /></p>
      <p className="text-sm">Taxa <Money cents={sale.feesCents} /> · entrega <Money cents={sale.deliveryCents} /> · líquido <Money cents={revenue - cogs - sale.feesCents - sale.deliveryCents} /></p>
      <p className="text-sm">Recebido <Money cents={paid} /></p>
      <ul className="mt-3 space-y-2 text-sm">
        {sale.items.map((item) => (
          <li key={item.id} className="rounded-lg border border-line p-2">
            <p>{item.name} · {item.quantity - item.qtyReturned} de {item.quantity}</p>
            <p className="text-metal">Receita <Money cents={item.revenueCents - item.revenueReturnedCents} /> · custo <Money cents={item.cogsCents - item.cogsReturnedCents} /></p>
            {sale.status === "confirmed" && item.quantity > item.qtyReturned ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label="Devolver"><input className={control} inputMode="numeric" value={qtys[item.id] ?? ""} onChange={(e) => setQtys({ ...qtys, [item.id]: e.target.value })} /></Field>
                <Field label="Destino">
                  <select className={control} value={dest[item.id] ?? "available"} onChange={(e) => setDest({ ...dest, [item.id]: e.target.value as "available" | "defective" })}>
                    <option value="available">Volta a vender</option>
                    <option value="defective">Defeito</option>
                  </select>
                </Field>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {sale.status === "confirmed" ? (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <MoneyField label="Receber agora" value={pay} onChange={setPay} />
            <Button disabled={busy || pay <= 0} onClick={() => void save(() => savePayment({ data: { saleId: id, direction: "in", amountCents: pay, paidAt: todayISO(), method: sale.paymentMethod || "Pix" } }), "Pagamento lançado")}>Receber</Button>
          </div>
          <MoneyField label="Estornar em dinheiro na devolução" value={refund} onChange={setRefund} />
          <Button className="w-full" disabled={busy} onClick={() => void save(() => returnSale({
            data: {
              saleId: id,
              returnedAt: todayISO(),
              refundCents: refund,
              items: sale.items.flatMap((item) => {
                const quantity = Number(qtys[item.id] || 0);
                return quantity > 0 ? [{ saleItemId: item.id, quantity, destination: dest[item.id] ?? "available" }] : [];
              }),
            },
          }), "Devolução registrada")}>Registrar devolução</Button>
          {sale.items.every((i) => i.qtyReturned === 0) ? (
            <Button tone="danger" disabled={busy} onClick={() => void save(async () => { await cancelSale({ data: { id } }); onClose(); }, "Venda cancelada e estoque devolvido")}>Cancelar venda</Button>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

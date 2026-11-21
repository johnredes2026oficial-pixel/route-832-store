import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Field, Money, MoneyField, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { PeriodBar, useRange } from "@/components/period-bar";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@/lib/commerce/labels";
import { formatDateBR } from "@/lib/commerce/money";
import { todayISO } from "@/lib/period";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { listExpenses, listPayments, loadDashboard, removeExpense, saveExpense } from "@/server/api";

export const Route = createFileRoute("/_app/financeiro")({ component: FinancePage });

function FinancePage() {
  const { user } = useCurrentUserState();
  const { range } = useRange();
  const { busy, save } = useSave();
  const dash = useQuery({ queryKey: ["dashboard", user?.id, range.from, range.to], queryFn: () => loadDashboard({ data: range }), enabled: Boolean(user) });
  const expenses = useQuery({ queryKey: ["expenses", user?.id], queryFn: () => listExpenses({ data: {} }), enabled: Boolean(user) });
  const payments = useQuery({ queryKey: ["payments", user?.id], queryFn: () => listPayments({ data: {} }), enabled: Boolean(user) });
  const [category, setCategory] = useState<(typeof EXPENSE_CATEGORIES)[number]["id"]>("operacional");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(todayISO());
  const [paid, setPaid] = useState(true);
  const [method, setMethod] = useState("Pix");
  const period = dash.data?.period;

  return (
    <div>
      <PageTitle title="Financeiro" />
      <PeriodBar />
      <p className="mb-3 text-sm text-metal">Faturamento é o que foi vendido. Lucro bruto tira o custo da mercadoria. Lucro líquido ainda tira taxa, entrega e despesa. Caixa é só o dinheiro que entrou e saiu. Frete da compra está no custo do produto, não lance de novo aqui.</p>
      <QueryState loading={dash.isLoading} error={dash.error}>
        {period ? (
          <div className="grid grid-cols-2 gap-2">
            <Card k="Faturamento" v={period.revenueCents} />
            <Card k="Lucro bruto" v={period.grossCents} />
            <Card k="Despesas" v={period.expensesCents + period.feesCents + period.deliveryCents} />
            <Card k="Lucro líquido" v={period.netCents} />
            <Card k="Entrou no caixa" v={period.cashInCents} />
            <Card k="Saiu do caixa" v={period.cashOutCents} />
          </div>
        ) : null}
      </QueryState>
      <form className="mt-4 space-y-3 rounded-xl border border-line bg-raised p-3" onSubmit={(e) => {
        e.preventDefault();
        void save(async () => {
          await saveExpense({ data: { category, description, amountCents: amount, spentAt: date, paid, method } });
          setDescription("");
          setAmount(0);
        }, "Despesa lançada");
      }}>
        <h2 className="font-display text-2xl uppercase">Nova despesa</h2>
        <Field label="Categoria">
          <select className={control} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
            {EXPENSE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Descrição"><input className={control} required value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <MoneyField label="Valor" value={amount} onChange={setAmount} />
          <Field label="Data"><input className={control} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Forma, se já pagou">
          <select className={control} value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Já saiu do caixa</label>
        <Button type="submit" disabled={busy}>Lançar despesa</Button>
      </form>
      <h2 className="mt-6 font-display text-2xl uppercase">Despesas</h2>
      <ul className="mt-2 space-y-2 text-sm">
        {expenses.data?.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-3">
            <span>{item.description}<br /><span className="text-metal">{formatDateBR(item.spentAt)} · {item.category}</span></span>
            <span className="text-right"><Money cents={item.amountCents} /><br /><button type="button" className="text-xs text-danger" onClick={() => void save(() => removeExpense({ data: { id: item.id } }), "Despesa removida")}>Excluir</button></span>
          </li>
        ))}
      </ul>
      <h2 className="mt-6 font-display text-2xl uppercase">Caixa</h2>
      <ul className="mt-2 space-y-2 text-sm">
        {payments.data?.map((item) => (
          <li key={item.id} className="rounded-lg border border-line p-3">
            <span className={item.direction === "in" ? "text-paper" : "text-danger"}>{item.direction === "in" ? "Entrada" : "Saída"} · <Money cents={item.amountCents} /></span>
            <p className="text-metal">{formatDateBR(item.paidAt)} · {item.method} · {item.saleNumber || item.purchaseNumber || item.notes || "Lançamento"}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ k, v }: { k: string; v: number }) {
  return <article className="rounded-xl border border-line bg-raised p-3"><p className="text-xs uppercase text-metal">{k}</p><p className="font-display text-2xl tabular-nums"><Money cents={v} /></p></article>;
}

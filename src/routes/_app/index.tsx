import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PeriodBar, useRange } from "@/components/period-bar";
import { Empty, Money, QueryState } from "@/components/kit";
import { formatBRL, formatPct } from "@/lib/commerce/money";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { loadDashboard } from "@/server/api";

export const Route = createFileRoute("/_app/")({ component: Home });

function Home() {
  const { user } = useCurrentUserState();
  const { range } = useRange();
  const query = useQuery({
    queryKey: ["dashboard", user?.id, range.from, range.to],
    queryFn: () => loadDashboard({ data: range }),
    enabled: Boolean(user),
  });
  const data = query.data;

  return (
    <div>
      <p className="text-xs uppercase tracking-widest text-amber">Painel</p>
      <h1 className="mb-1 font-display text-4xl uppercase leading-none">A estrada de hoje</h1>
      <p className="mb-4 text-sm text-metal">Posição do estoque é agora. Vendas, lucro e caixa respeitam o período.</p>
      <PeriodBar />
      <QueryState loading={query.isLoading} error={query.error}>
        {data ? (
          <>
            <section className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Kpi label="Investimento em mercadoria" value={data.snapshot.investmentCents} hint="Compras efetivadas, sem o que ainda é só plano" />
              <Kpi label="Estoque ao custo" value={data.snapshot.stockCostCents} hint="No depósito, inclusive a conferir e com defeito" />
              <Kpi label="Potencial de venda" value={data.snapshot.potentialCents} hint="Disponível e reservado pelo preço atual" />
              <Kpi label="Lucro líquido" value={data.period.netCents} hint="Bruto menos taxas, entrega e despesas" amber />
            </section>
            <section className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Stat label="Produtos" value={String(data.snapshot.products)} />
              <Stat label="Disponíveis" value={String(data.snapshot.unitsAvailable)} hint={`${data.snapshot.unitsReserved} reservadas`} />
              <Stat label="Em trânsito" value={String(data.snapshot.unitsTransit)} hint={`${data.snapshot.unitsUnchecked} a conferir`} />
              <Stat label="Defeito" value={String(data.snapshot.unitsDefective)} />
            </section>
            <section className="mt-4 grid gap-3 lg:grid-cols-3">
              <Chart title="Vendas" dataKey="revenueCents" rows={data.series} />
              <Chart title="Lucro" dataKey="profitCents" rows={data.series} />
              <Chart title="Compras" dataKey="purchaseCents" rows={data.series} />
            </section>
            <section className="mt-4 grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-line bg-raised p-4">
                <h2 className="font-display text-2xl uppercase">No período</h2>
                <Line k="Faturamento" v={data.period.revenueCents} />
                <Line k="Custo da mercadoria" v={data.period.cogsCents} />
                <Line k="Lucro bruto" v={data.period.grossCents} />
                <Line k="Taxas e entrega das vendas" v={data.period.feesCents + data.period.deliveryCents} />
                <Line k="Despesas operacionais" v={data.period.expensesCents} />
                <Line k="Dinheiro que entrou" v={data.period.cashInCents} />
                <Line k="Dinheiro que saiu" v={data.period.cashOutCents} />
                <p className="mt-2 text-xs text-metal">Venda a prazo entra no faturamento, mas só entra no caixa quando o pagamento é lançado.</p>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border border-line bg-raised p-4">
                  <h2 className="font-display text-2xl uppercase">Estoque baixo</h2>
                  {data.snapshot.lowStock.length === 0 ? (
                    <p className="mt-2 text-sm text-metal">Nenhum produto no mínimo. Defina o estoque mínimo no cadastro.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {data.snapshot.lowStock.map((item) => (
                        <li key={item.id}>
                          <Link to="/produtos/$id" params={{ id: item.id }} className="flex items-center justify-between gap-2 text-sm">
                            <span>{item.name}</span>
                            <span className="tabular-nums text-amber">{item.onHand}/{item.minStock}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-xl border border-line bg-raised p-4">
                  <h2 className="font-display text-2xl uppercase">Mais vendidos</h2>
                  {data.topSold.length === 0 ? <p className="mt-2 text-sm text-metal">Sem vendas neste período.</p> : (
                    <ul className="mt-2 space-y-2 text-sm">
                      {data.topSold.map((item) => (
                        <li key={item.name} className="flex justify-between gap-2">
                          <span>{item.name}</span>
                          <span className="tabular-nums text-metal">{item.qty} un.</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <h2 className="mt-4 font-display text-2xl uppercase">Maior margem</h2>
                  {data.topMargin.length === 0 ? <p className="mt-2 text-sm text-metal">A margem aparece depois da primeira venda.</p> : (
                    <ul className="mt-2 space-y-2 text-sm">
                      {data.topMargin.map((item) => (
                        <li key={item.name} className="flex justify-between gap-2">
                          <span>{item.name}</span>
                          <span className="text-amber">{formatPct(item.marginPct)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
            {data.snapshot.products === 0 ? (
              <div className="mt-4">
                <Empty title="A loja ainda está vazia" body="Cadastre o primeiro produto e, se ele já foi comprado, registre o lote. Nada aqui é dado de exemplo." />
              </div>
            ) : null}
          </>
        ) : null}
      </QueryState>
    </div>
  );
}

function Kpi({ label, value, hint, amber = false }: { label: string; value: number; hint: string; amber?: boolean }) {
  return (
    <article className={`rounded-xl border p-3 ${amber ? "border-amber bg-amber text-ink" : "border-line bg-raised"}`}>
      <p className={`text-xs uppercase tracking-wide ${amber ? "text-ink/80" : "text-metal"}`}>{label}</p>
      <p className="mt-1 font-display text-3xl leading-none tabular-nums">{value < 0 && !amber ? <span className="text-danger"><Money cents={value} /></span> : <Money cents={value} />}</p>
      <p className={`mt-1 text-xs ${amber ? "text-ink/80" : "text-metal"}`}>{hint}</p>
    </article>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <article className="rounded-xl border border-line bg-raised p-3">
      <p className="text-xs uppercase tracking-wide text-metal">{label}</p>
      <p className="font-display text-3xl leading-none tabular-nums">{value}</p>
      {hint ? <p className="text-xs text-metal">{hint}</p> : null}
    </article>
  );
}

function Line({ k, v }: { k: string; v: number }) {
  return (
    <p className="mt-2 flex items-center justify-between gap-3 text-sm">
      <span className="text-metal">{k}</span>
      <Money cents={v} />
    </p>
  );
}

function Chart({ title, dataKey, rows }: { title: string; dataKey: "revenueCents" | "profitCents" | "purchaseCents"; rows: { label: string; revenueCents: number; profitCents: number; purchaseCents: number }[] }) {
  const has = rows.some((r) => r[dataKey] !== 0);
  return (
    <article className="rounded-xl border border-line bg-raised p-3">
      <h2 className="mb-2 font-display text-2xl uppercase">{title}</h2>
      {has ? (
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="label" stroke="var(--color-metal)" fontSize={11} />
              <YAxis hide />
              <Tooltip
                formatter={(value) => formatBRL(Number(value ?? 0))}
                contentStyle={{ background: "var(--color-asphalt)", border: "1px solid var(--color-line)", color: "var(--color-paper)" }}
              />
              <Bar dataKey={dataKey} fill="var(--color-amber)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-metal">Sem movimento neste gráfico.</p>
      )}
    </article>
  );
}

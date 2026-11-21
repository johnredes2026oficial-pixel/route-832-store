import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Button, PageTitle, QueryState, control } from "@/components/kit";
import { PeriodBar, useRange } from "@/components/period-bar";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { loadReport } from "@/server/api";
import { useState } from "react";

const kinds = [
  ["estoque", "Estoque atual"],
  ["transito", "Aguardando entrega"],
  ["comprados", "Itens comprados"],
  ["compras", "Compras"],
  ["investimento", "Investimento"],
  ["vendidos", "Vendas"],
  ["lucro", "Lucro por produto"],
  ["mais_vendidos", "Mais vendidos"],
  ["sem_movimento", "Sem movimentação"],
  ["despesas", "Despesas"],
] as const;

export const Route = createFileRoute("/_app/relatorios")({ component: ReportsPage });

function ReportsPage() {
  const { user } = useCurrentUserState();
  const { range } = useRange();
  const [kind, setKind] = useState<(typeof kinds)[number][0]>("estoque");
  const query = useQuery({
    queryKey: ["report", user?.id, kind, range.from, range.to],
    queryFn: () => loadReport({ data: { kind, ...range } }),
    enabled: Boolean(user),
  });
  const report = query.data;

  function csv() {
    if (!report) return;
    const esc = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const body = [report.columns, ...report.rows].map((row) => row.map(esc).join(";")).join("\n");
    const blob = new Blob([`\uFEFF${body}`], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `route832-${kind}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div>
      <PageTitle title="Relatórios" />
      <PeriodBar />
      <label className="mb-3 block text-sm">
        <span className="mb-1 block text-metal">Relatório</span>
        <select className={control} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          {kinds.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className="no-print mb-3 flex gap-2">
        <Button tone="ghost" onClick={csv} disabled={!report}>Exportar CSV</Button>
        <Button tone="ghost" onClick={() => window.print()} disabled={!report}>Exportar PDF</Button>
      </div>
      <QueryState loading={query.isLoading} error={query.error}>
        {report ? (
          <article id="report-sheet">
            <h2 className="font-display text-2xl uppercase">{report.title}</h2>
            {report.rows.length === 0 ? <p className="mt-3 text-sm text-metal">Nada neste recorte.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr>{report.columns.map((col) => <th key={col} className="border-b border-line px-2 py-2 text-xs uppercase text-metal">{col}</th>)}</tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row, i) => (
                      <tr key={i}>{row.map((cell, j) => <td key={j} className="border-b border-line px-2 py-2 align-top">{cell}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        ) : null}
      </QueryState>
    </div>
  );
}

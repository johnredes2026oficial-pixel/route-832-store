import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { UserButton } from "@/lib/auth/gates";
import { Button, Field, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { createCategory, deleteCategory, listCategories, loadAudit, loadSettings, runIntegrity, saveSettings } from "@/server/api";

export const Route = createFileRoute("/_app/configuracoes")({ component: SettingsPage });

function SettingsPage() {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const settings = useQuery({ queryKey: ["settings", user?.id], queryFn: () => loadSettings({ data: {} }), enabled: Boolean(user) });
  const categories = useQuery({ queryKey: ["categories", user?.id], queryFn: () => listCategories({ data: {} }), enabled: Boolean(user) });
  const audit = useQuery({ queryKey: ["audit", user?.id], queryFn: () => loadAudit({ data: {} }), enabled: Boolean(user) });
  const [name, setName] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [report, setReport] = useState<string[]>([]);
  const storeName = name ?? settings.data?.name ?? "";
  const storeCity = city ?? settings.data?.city ?? "";

  return (
    <div>
      <PageTitle title="Configurações" />
      <div className="mb-4 rounded-xl border border-line bg-raised p-3"><UserButton /></div>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(() => saveSettings({ data: { name: storeName, city: storeCity } }), "Loja atualizada"); }}>
        <Field label="Nome da loja"><input className={control} required value={storeName} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Cidade"><input className={control} value={storeCity} onChange={(e) => setCity(e.target.value)} /></Field>
        <Button type="submit" disabled={busy}>Salvar</Button>
      </form>
      <h2 className="mt-6 font-display text-2xl uppercase">Categorias</h2>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void save(async () => { await createCategory({ data: { name: category } }); setCategory(""); }, "Categoria criada"); }}>
        <input className={control} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Nova categoria" />
        <Button type="submit" disabled={busy}>Add</Button>
      </form>
      <ul className="mt-2 space-y-1 text-sm">
        {categories.data?.map((item) => (
          <li key={item.id} className="flex items-center justify-between border-b border-line py-2">
            {item.name}
            <button type="button" className="text-danger" onClick={() => void save(() => deleteCategory({ data: { id: item.id } }))}>Excluir</button>
          </li>
        ))}
      </ul>
      <h2 className="mt-6 font-display text-2xl uppercase">Como o número fecha</h2>
      <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-metal">
        <li>Comprado não é disponível. Só entra para venda depois de receber e conferir.</li>
        <li>Reserva sai do disponível. Cancelar a reserva devolve.</li>
        <li>O custo de cada lote, com frete e taxas rateados, fica guardado. A venda usa o lote mais antigo primeiro.</li>
        <li>Lucro bruto é receita menos esse custo. Lucro líquido ainda desconta taxa, entrega e despesa operacional.</li>
        <li>Venda a prazo não entra no caixa até o pagamento. O frete da compra entra no custo, não como despesa de novo.</li>
        <li>Arquivar produto não apaga compra nem venda.</li>
        <li>O cadastro, a foto, o preço e o saldo disponível são a base de um catálogo futuro. A vitrine ainda não está aberta.</li>
      </ul>
      <h2 className="mt-6 font-display text-2xl uppercase">Verificação</h2>
      <p className="text-sm text-metal">Roda um ciclo completo de compra, recebimento, reserva, venda, devolução e lucro, e desfaz tudo. Não mexe nos seus dados.</p>
      <Button className="mt-2" disabled={busy} onClick={() => void save(async () => setReport(await runIntegrity({ data: {} })), "Verificação concluída")}>Testar integridade</Button>
      {report.length ? <ul className="mt-3 space-y-1 text-sm">{report.map((line) => <li key={line}>{line}</li>)}</ul> : null}
      <h2 className="mt-6 font-display text-2xl uppercase">Atividade</h2>
      <QueryState loading={audit.isLoading} error={audit.error}>
        <ul className="space-y-1 text-sm text-metal">
          {audit.data?.map((item, i) => <li key={i}>{item.action} · {item.entity} · {item.detail}</li>)}
        </ul>
      </QueryState>
    </div>
  );
}

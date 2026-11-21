import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Empty, Field, Modal, Money, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { PURCHASE_STATUS } from "@/lib/commerce/labels";
import { formatDateBR } from "@/lib/commerce/money";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { createSupplier, deleteSupplier, listSuppliers, supplierDetail, updateSupplier } from "@/server/api";

export const Route = createFileRoute("/_app/fornecedores")({ component: SuppliersPage });

function SuppliersPage() {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["suppliers", user?.id], queryFn: () => listSuppliers({ data: {} }), enabled: Boolean(user) });
  return (
    <div>
      <PageTitle title="Fornecedores" action={<Button onClick={() => setOpen(true)}>Novo</Button>} />
      <QueryState loading={query.isLoading} error={query.error}>
        {query.data?.length === 0 ? <Empty title="Sem fornecedores" body="Cadastre quem vende para a loja. O comparativo de preço nasce das compras reais." /> : (
          <ul className="space-y-2">
            {query.data?.map((item) => (
              <li key={String(item.id)}>
                <button type="button" className="w-full rounded-xl border border-line bg-raised p-3 text-left" onClick={() => setCurrent(String(item.id))}>
                  <p className="font-semibold">{String(item.name)}</p>
                  <p className="text-sm text-metal">{[item.city, item.whatsapp].filter(Boolean).join(" · ") || "Sem contato"}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {open ? <SupplierForm onClose={() => setOpen(false)} /> : null}
      {current ? <SupplierView id={current} onClose={() => setCurrent(null)} busy={busy} save={save} /> : null}
    </div>
  );
}

function SupplierForm({ onClose, initial }: { onClose: () => void; initial?: { id: string; name: string; contact: string; whatsapp: string; city: string; notes: string } }) {
  const { busy, save } = useSave();
  const [name, setName] = useState(initial?.name ?? "");
  const [contact, setContact] = useState(initial?.contact ?? "");
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  return (
    <Modal title={initial ? "Editar fornecedor" : "Novo fornecedor"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        void save(async () => {
          if (initial) await updateSupplier({ data: { id: initial.id, name, contact, whatsapp, city, notes } });
          else await createSupplier({ data: { name, contact, whatsapp, city, notes } });
          onClose();
        }, "Fornecedor salvo");
      }}>
        <Field label="Nome"><input className={control} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Contato"><input className={control} value={contact} onChange={(e) => setContact(e.target.value)} /></Field>
        <Field label="WhatsApp"><input className={control} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} /></Field>
        <Field label="Cidade"><input className={control} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
        <Field label="Observações"><textarea className={control} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Button type="submit" disabled={busy} className="w-full">Salvar</Button>
      </form>
    </Modal>
  );
}

function SupplierView({ id, onClose, busy, save }: { id: string; onClose: () => void; busy: boolean; save: ReturnType<typeof useSave>["save"] }) {
  const { user } = useCurrentUserState();
  const [edit, setEdit] = useState(false);
  const query = useQuery({ queryKey: ["supplier", user?.id, id], queryFn: () => supplierDetail({ data: { id } }), enabled: Boolean(user) });
  const data = query.data;
  if (!data) return <Modal title="Fornecedor" onClose={onClose}><QueryState loading={query.isLoading} error={query.error}>{null}</QueryState></Modal>;
  const s = data.supplier;
  return (
    <Modal title={String(s.name)} onClose={onClose}>
      <p className="text-sm text-metal">{[s.contact, s.whatsapp, s.city].filter(Boolean).join(" · ")}</p>
      {s.notes ? <p className="mt-2 text-sm">{String(s.notes)}</p> : null}
      <h3 className="mt-4 font-display text-2xl uppercase">Preços praticados</h3>
      {data.prices.length === 0 ? <p className="text-sm text-metal">Sem compras deste fornecedor.</p> : data.prices.map((p) => (
        <p key={p.name} className="mt-2 text-sm">{p.name}: {p.lots} lote(s), {formatMoney(p.minCents)} a {formatMoney(p.maxCents)}, média {formatMoney(p.avgCents)}</p>
      ))}
      <h3 className="mt-4 font-display text-2xl uppercase">Compras</h3>
      {data.purchases.map((p) => (
        <p key={p.id} className="mt-2 text-sm">{p.number} · {formatDateBR(p.purchasedAt)} · {PURCHASE_STATUS[p.status] ?? p.status} · <Money cents={p.totalCents} /></p>
      ))}
      <div className="mt-4 flex gap-2">
        <Button tone="ghost" onClick={() => setEdit(true)}>Editar</Button>
        <Button tone="danger" disabled={busy} onClick={() => void save(async () => { await deleteSupplier({ data: { id } }); onClose(); }, "Fornecedor removido")}>Excluir</Button>
      </div>
      {edit ? <SupplierForm initial={{ id, name: String(s.name), contact: String(s.contact ?? ""), whatsapp: String(s.whatsapp ?? ""), city: String(s.city ?? ""), notes: String(s.notes ?? "") }} onClose={() => setEdit(false)} /> : null}
    </Modal>
  );
}

function formatMoney(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

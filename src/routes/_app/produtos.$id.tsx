import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Field, Money, MoneyField, QueryState, control, useSave } from "@/components/kit";
import { compressImage } from "@/lib/image";
import { MOVEMENT_LABEL, PURCHASE_STATUS } from "@/lib/commerce/labels";
import { formatBRL, formatDateBR, formatPct } from "@/lib/commerce/money";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { archiveProduct, editProduct, getProduct, listCategories, listSuppliers } from "@/server/api";

export const Route = createFileRoute("/_app/produtos/$id")({ component: ProductPage });

function ProductPage() {
  const { id } = Route.useParams();
  const { user } = useCurrentUserState();
  const query = useQuery({
    queryKey: ["product", user?.id, id],
    queryFn: () => getProduct({ data: { id } }),
    enabled: Boolean(user),
  });
  const item = query.data;
  return (
    <div>
      <Link to="/produtos" className="text-sm text-metal">Voltar aos produtos</Link>
      <QueryState loading={query.isLoading} error={query.error}>
        {item ? (
          <>
            <div className="mt-2 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-widest text-amber">{item.sku}</p>
                <h1 className="font-display text-4xl uppercase leading-none">{item.name}</h1>
                <p className="text-sm text-metal">{[item.brand, item.categoryName, item.supplierName].filter(Boolean).join(" · ")}</p>
              </div>
              {item.archived ? <Badge>Arquivado</Badge> : null}
            </div>
            {item.photo ? <img src={item.photo} alt="" className="mt-3 h-48 w-full rounded-xl object-cover" /> : null}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Info label="Preço" value={formatBRL(item.salePriceCents)} />
              <Info label="Custo médio" value={item.avgCostCents == null ? "—" : formatBRL(item.avgCostCents)} />
              <Info label="Disponível" value={String(item.roll.available)} />
              <Info label="Reservado" value={String(item.roll.reserved)} />
              <Info label="Em trânsito" value={String(item.roll.transit)} />
              <Info label="A conferir" value={String(item.roll.unchecked)} />
              <Info label="Defeito" value={String(item.roll.defective)} />
              <Info label="Vendido" value={String(item.roll.sold)} />
            </div>
            {item.avgCostCents != null && item.salePriceCents > 0 ? (
              <p className="mt-2 text-sm text-metal">Margem atual {formatPct(((item.salePriceCents - item.avgCostCents) / item.salePriceCents) * 100)}. O custo médio usa o que ainda está com a loja, não só o último lote.</p>
            ) : null}
            <Editor item={item} />
            <Section title="Lotes de compra">
              {item.lots.length === 0 ? <p className="text-sm text-metal">Nenhuma compra deste produto.</p> : item.lots.map((lot) => (
                <article key={lot.id} className="mt-2 rounded-lg border border-line p-3 text-sm">
                  <p className="font-semibold">{lot.number} · {formatDateBR(lot.purchasedAt)}</p>
                  <p className="text-metal">{PURCHASE_STATUS[lot.status] ?? lot.status}{lot.supplierName ? ` · ${lot.supplierName}` : ""}</p>
                  <p className="mt-1">{lot.qtyOriginal} un. · unitário {formatBRL(lot.unitCostCents)} · extra {formatBRL(lot.extraCents)} · lote {formatBRL(lot.landedCents)}</p>
                  <p className="text-metal">Trânsito {lot.transit} · conferir {lot.unchecked} · disponível {lot.available} · reservado {lot.reserved} · vendido {lot.sold} · defeito {lot.defective}</p>
                </article>
              ))}
            </Section>
            <Section title="Fornecedores deste produto">
              {item.compare.length === 0 ? <p className="text-sm text-metal">Ainda não há compra com fornecedor.</p> : item.compare.map((c) => (
                <p key={c.name} className="mt-2 text-sm">{c.name}: {c.lots} lote(s), de {formatBRL(c.minCents)} a {formatBRL(c.maxCents)}, média {formatBRL(c.avgCents)}</p>
              ))}
            </Section>
            <Section title="Histórico de preço">
              {item.history.length === 0 ? <p className="text-sm text-metal">Sem alteração de preço.</p> : item.history.map((h, i) => (
                <p key={i} className="mt-1 text-sm text-metal">{formatBRL(h.oldCents)} → {formatBRL(h.newCents)}</p>
              ))}
            </Section>
            <Section title="Movimentos">
              {item.movements.length === 0 ? <p className="text-sm text-metal">Sem movimento.</p> : item.movements.map((m, i) => (
                <p key={i} className="mt-1 text-sm">{formatDateBR(m.occurredOn)} · {MOVEMENT_LABEL[m.kind] ?? m.kind} · {m.quantity} · {m.origin}</p>
              ))}
            </Section>
          </>
        ) : null}
      </QueryState>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-raised p-3">
      <p className="text-xs uppercase text-metal">{label}</p>
      <p className="font-display text-2xl tabular-nums">{value}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="font-display text-2xl uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Editor({ item }: { item: Awaited<ReturnType<typeof getProduct>> }) {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const categories = useQuery({ queryKey: ["categories", user?.id], queryFn: () => listCategories({ data: {} }), enabled: Boolean(user) });
  const suppliers = useQuery({ queryKey: ["suppliers", user?.id], queryFn: () => listSuppliers({ data: {} }), enabled: Boolean(user) });
  const [name, setName] = useState(item.name);
  const [brand, setBrand] = useState(item.brand);
  const [categoryId, setCategoryId] = useState(item.categoryId ?? "");
  const [newCategory, setNewCategory] = useState("");
  const [supplierId, setSupplierId] = useState(item.supplierId ?? "");
  const [description, setDescription] = useState(item.description);
  const [notes, setNotes] = useState(item.notes);
  const [photo, setPhoto] = useState(item.photo);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [price, setPrice] = useState(item.salePriceCents);
  const [minStock, setMinStock] = useState(item.minStock);

  return (
    <form
      className="mt-4 space-y-3 rounded-xl border border-line bg-raised p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save(() => editProduct({
          data: {
            id: item.id, name, brand, categoryId: categoryId || null, newCategory, supplierId: supplierId || null,
            description, notes, photo, photoChanged, salePriceCents: price, minStock,
          },
        }), "Produto atualizado");
      }}
    >
      <h2 className="font-display text-2xl uppercase">Editar cadastro</h2>
      <p className="text-xs text-metal">Custo fica no lote. Mudar o preço aqui não reescreve vendas antigas.</p>
      <Field label="Nome"><input className={control} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Marca"><input className={control} value={brand} onChange={(e) => setBrand(e.target.value)} /></Field>
      <MoneyField label="Preço de venda" value={price} onChange={setPrice} />
      <Field label="Estoque mínimo"><input className={control} type="number" min={0} value={minStock} onChange={(e) => setMinStock(Number(e.target.value))} /></Field>
      <Field label="Categoria">
        <select className={control} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Sem categoria</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Nova categoria"><input className={control} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} /></Field>
      <Field label="Fornecedor">
        <select className={control} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">Sem fornecedor</option>
          {suppliers.data?.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.name)}</option>)}
        </select>
      </Field>
      <Field label="Descrição"><textarea className={control} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Field label="Observações"><textarea className={control} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Field label="Trocar foto">
        <input className={control} type="file" accept="image/*" capture="environment" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            setPhoto(await compressImage(file));
            setPhotoChanged(true);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Foto inválida");
          }
        }} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button>
        <Button tone="ghost" disabled={busy} onClick={() => void save(() => archiveProduct({ data: { id: item.id, archived: !item.archived } }), item.archived ? "Produto reativado" : "Produto arquivado")}>
          {item.archived ? "Reativar" : "Arquivar"}
        </Button>
      </div>
    </form>
  );
}

import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Empty, Field, Modal, Money, MoneyField, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { compressImage } from "@/lib/image";
import { PAYMENT_METHODS } from "@/lib/commerce/labels";
import { formatPct } from "@/lib/commerce/money";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { listCategories, listProducts, listSuppliers, saveProduct } from "@/server/api";
import { todayISO } from "@/lib/period";

export const Route = createFileRoute("/_app/produtos")({ component: ProductsPage });

function ProductsPage() {
  const { user } = useCurrentUserState();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [archived, setArchived] = useState(false);
  const query = useQuery({
    queryKey: ["products", user?.id, q, archived],
    queryFn: () => listProducts({ data: { q, archived } }),
    enabled: Boolean(user),
  });

  return (
    <div>
      <PageTitle title="Produtos" action={<Button onClick={() => setOpen(true)}>Novo</Button>} />
      <div className="mb-3 flex gap-2">
        <input className={control} placeholder="Buscar nome, SKU ou marca" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="min-h-11 shrink-0 rounded-lg border border-line px-3 text-sm" onClick={() => setArchived((v) => !v)}>
          {archived ? "Ver ativos" : "Arquivados"}
        </button>
      </div>
      <QueryState loading={query.isLoading} error={query.error}>
        {query.data && query.data.length === 0 ? (
          <Empty title="Nenhum produto" body="O cadastro começa vazio de propósito. Crie o primeiro item da loja." />
        ) : (
          <ul className="space-y-2">
            {query.data?.map((item) => (
              <li key={item.id}>
                <Link to="/produtos/$id" params={{ id: item.id }} className="block rounded-xl border border-line bg-raised p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{item.name}</p>
                      <p className="text-xs text-metal">{item.sku}{item.brand ? ` · ${item.brand}` : ""}{item.categoryName ? ` · ${item.categoryName}` : ""}</p>
                    </div>
                    <Money cents={item.salePriceCents} strong />
                  </div>
                  <p className="mt-2 text-sm text-metal">
                    {item.available} disponíveis · {item.reserved} reservadas · {item.transit} em trânsito
                    {item.avgCostCents != null ? ` · margem ${formatPct(item.marginPct ?? 0)}` : ""}
                    {item.low ? " · estoque baixo" : ""}
                    {item.archived ? " · arquivado" : ""}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {open ? <ProductForm onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

export function ProductForm({ onClose }: { onClose: () => void }) {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const categories = useQuery({ queryKey: ["categories", user?.id], queryFn: () => listCategories({ data: {} }), enabled: Boolean(user) });
  const suppliers = useQuery({ queryKey: ["suppliers", user?.id], queryFn: () => listSuppliers({ data: {} }), enabled: Boolean(user) });
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState("");
  const [price, setPrice] = useState(0);
  const [minStock, setMinStock] = useState(0);
  const [withLot, setWithLot] = useState(false);
  const [status, setStatus] = useState<"planned" | "purchased">("purchased");
  const [date, setDate] = useState(todayISO());
  const [expected, setExpected] = useState("");
  const [qty, setQty] = useState(1);
  const [cost, setCost] = useState(0);
  const [freight, setFreight] = useState(0);
  const [fees, setFees] = useState(0);
  const [extra, setExtra] = useState(0);
  const [method, setMethod] = useState("Pix");
  const [payNow, setPayNow] = useState(false);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    try {
      setPhoto(await compressImage(file));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Foto inválida");
    }
  }

  return (
    <Modal title="Novo produto" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save(async () => {
            await saveProduct({
              data: {
                name,
                brand,
                categoryId: categoryId || null,
                newCategory,
                supplierId: supplierId || null,
                description,
                notes,
                photo,
                salePriceCents: price,
                minStock,
                lot: withLot
                  ? {
                      quantity: qty,
                      unitCostCents: cost,
                      status,
                      purchasedAt: date,
                      expectedAt: expected || null,
                      freightCents: freight,
                      feesCents: fees,
                      extraCents: extra,
                      paymentMethod: method,
                      payNow,
                      supplierId: supplierId || null,
                    }
                  : undefined,
              },
            });
            onClose();
          }, "Produto salvo");
        }}
      >
        <Field label="Nome"><input className={control} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Marca"><input className={control} value={brand} onChange={(e) => setBrand(e.target.value)} /></Field>
          <Field label="Estoque mínimo"><input className={control} type="number" min={0} value={minStock} onChange={(e) => setMinStock(Number(e.target.value))} /></Field>
        </div>
        <MoneyField label="Preço de venda" value={price} onChange={setPrice} />
        <Field label="Categoria">
          <select className={control} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sem categoria</option>
            {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Ou nova categoria"><input className={control} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} /></Field>
        <Field label="Fornecedor">
          <select className={control} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Sem fornecedor</option>
            {suppliers.data?.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.name)}</option>)}
          </select>
        </Field>
        <Field label="Descrição"><textarea className={control} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Observações"><textarea className={control} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Field label="Foto (câmera ou galeria)">
          <input className={control} type="file" accept="image/*" capture="environment" onChange={(e) => void onPhoto(e.target.files?.[0])} />
        </Field>
        {photo ? <img src={photo} alt="" className="h-28 rounded-lg object-cover" /> : null}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={withLot} onChange={(e) => setWithLot(e.target.checked)} />
          Registrar a compra deste produto agora
        </label>
        {withLot ? (
          <div className="space-y-3 rounded-xl border border-line p-3">
            <p className="text-xs text-metal">Planejado não entra no estoque nem no investimento. Comprado fica em trânsito até você receber e conferir.</p>
            <Field label="Situação">
              <select className={control} value={status} onChange={(e) => setStatus(e.target.value as "planned" | "purchased")}>
                <option value="planned">Planejado</option>
                <option value="purchased">Comprado, aguardando entrega</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Data"><input className={control} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              <Field label="Previsão"><input className={control} type="date" value={expected} onChange={(e) => setExpected(e.target.value)} /></Field>
              <Field label="Quantidade"><input className={control} type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
              <MoneyField label="Custo unitário" value={cost} onChange={setCost} />
              <MoneyField label="Frete" value={freight} onChange={setFreight} />
              <MoneyField label="Taxas" value={fees} onChange={setFees} />
              <MoneyField label="Outras despesas" value={extra} onChange={setExtra} />
              <Field label="Pagamento">
                <select className={control} value={method} onChange={(e) => setMethod(e.target.value)}>
                  {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
            </div>
            {status === "purchased" ? (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} />
                Já saiu do caixa
              </label>
            ) : null}
          </div>
        ) : null}
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Salvando…" : "Salvar produto"}</Button>
      </form>
    </Modal>
  );
}



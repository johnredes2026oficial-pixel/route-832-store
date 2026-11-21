import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Field, Modal, MoneyField, PageTitle, QueryState, control, useSave } from "@/components/kit";
import { MOVEMENT_LABEL } from "@/lib/commerce/labels";
import { formatDateBR } from "@/lib/commerce/money";
import { todayISO } from "@/lib/period";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cancelReservation, convertReservation, markDefective, saveReservation, stockOverview } from "@/server/api";

export const Route = createFileRoute("/_app/estoque")({ component: StockPage });

function StockPage() {
  const { user } = useCurrentUserState();
  const { busy, save } = useSave();
  const query = useQuery({ queryKey: ["stock", user?.id], queryFn: () => stockOverview({ data: {} }), enabled: Boolean(user) });
  const [reserveFor, setReserveFor] = useState<string | null>(null);
  const [defectFor, setDefectFor] = useState<string | null>(null);
  const [sellFor, setSellFor] = useState<string | null>(null);
  const data = query.data;
  return (
    <div>
      <PageTitle title="Estoque" />
      <p className="mb-3 text-sm text-metal">Disponível é o que pode ser vendido. Reservado já saiu desse saldo. Defeito não vende.</p>
      <QueryState loading={query.isLoading} error={query.error}>
        {data ? (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Tile label="Disponível" value={data.totals.available} />
              <Tile label="Reservado" value={data.totals.reserved} />
              <Tile label="Em trânsito" value={data.totals.transit} />
              <Tile label="A conferir" value={data.totals.unchecked} />
              <Tile label="Defeito" value={data.totals.defective} />
              <Tile label="Planejado" value={data.totals.planned} />
            </div>
            <ul className="mt-4 space-y-2">
              {data.products.filter((p) => p.available + p.reserved + p.transit + p.unchecked + p.defective + p.planned > 0).map((p) => (
                <li key={p.id} className="rounded-xl border border-line bg-raised p-3">
                  <Link to="/produtos/$id" params={{ id: p.id }} className="font-semibold">{p.name}</Link>
                  <p className="text-xs text-metal">{p.sku}</p>
                  <p className="mt-1 text-sm">Disp. {p.available} · Res. {p.reserved} · Trânsito {p.transit} · Conferir {p.unchecked} · Defeito {p.defective}</p>
                  <div className="mt-2 flex gap-2">
                    <Button tone="ghost" onClick={() => setReserveFor(p.id)} disabled={p.available <= 0}>Reservar</Button>
                    <Button tone="ghost" onClick={() => setDefectFor(p.id)} disabled={p.available <= 0}>Defeito</Button>
                  </div>
                </li>
              ))}
            </ul>
            <h2 className="mt-6 font-display text-2xl uppercase">Reservas ativas</h2>
            {data.reservations.length === 0 ? <p className="text-sm text-metal">Nenhuma reserva.</p> : data.reservations.map((r) => (
              <article key={r.id} className="mt-2 rounded-xl border border-line p-3 text-sm">
                <p className="font-semibold">{r.productName} · {r.quantity} un.</p>
                <p className="text-metal">{r.customerName || "Sem cliente"}</p>
                <div className="mt-2 flex gap-2">
                  <Button tone="ghost" disabled={busy} onClick={() => void save(() => cancelReservation({ data: { id: r.id } }), "Reserva cancelada")}>Cancelar</Button>
                  <Button disabled={busy} onClick={() => setSellFor(r.id)}>Vender</Button>
                </div>
              </article>
            ))}
            <h2 className="mt-6 font-display text-2xl uppercase">Movimentos</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {data.movements.map((m, i) => (
                <li key={i} className="flex justify-between gap-2 border-b border-line py-2">
                  <span>{m.name}<br /><span className="text-metal">{MOVEMENT_LABEL[m.kind] ?? m.kind} · {m.origin}</span></span>
                  <span className="tabular-nums">{m.quantity}<br /><span className="text-metal">{formatDateBR(m.occurredOn)}</span></span>
                </li>
              ))}
            </ul>
            {reserveFor ? <QtyModal title="Reservar" productId={reserveFor} onClose={() => setReserveFor(null)} kind="reserve" /> : null}
            {defectFor ? <QtyModal title="Marcar defeito" productId={defectFor} onClose={() => setDefectFor(null)} kind="defect" /> : null}
            {sellFor ? <SellReservation id={sellFor} price={data.reservations.find((r) => r.id === sellFor)?.salePriceCents ?? 0} onClose={() => setSellFor(null)} /> : null}
          </>
        ) : null}
      </QueryState>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-line bg-raised p-3"><p className="text-xs uppercase text-metal">{label}</p><p className="font-display text-3xl tabular-nums">{value}</p></div>;
}

function QtyModal({ title, productId, onClose, kind }: { title: string; productId: string; onClose: () => void; kind: "reserve" | "defect" }) {
  const { busy, save } = useSave();
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState("");
  const [reason, setReason] = useState("");
  return (
    <Modal title={title} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        void save(async () => {
          if (kind === "reserve") await saveReservation({ data: { productId, quantity, customerName } });
          else await markDefective({ data: { productId, quantity, reason } });
          onClose();
        }, "Estoque atualizado");
      }}>
        <Field label="Quantidade"><input className={control} type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} /></Field>
        {kind === "reserve" ? <Field label="Cliente"><input className={control} value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field> : <Field label="Motivo"><input className={control} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        <Button type="submit" disabled={busy} className="w-full">Confirmar</Button>
      </form>
    </Modal>
  );
}

function SellReservation({ id, price, onClose }: { id: string; price: number; onClose: () => void }) {
  const { busy, save } = useSave();
  const [unit, setUnit] = useState(price);
  const [payNow, setPayNow] = useState(true);
  return (
    <Modal title="Vender reserva" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        void save(async () => {
          const result = await convertReservation({ data: { reservationId: id, soldAt: todayISO(), unitPriceCents: unit, payNow, paymentMethod: "Pix" } });
          if (result.warnings[0]) {
            const { toast } = await import("sonner");
            toast.warning(result.warnings[0]);
          }
          onClose();
        }, "Reserva vendida");
      }}>
        <MoneyField label="Preço unitário" value={unit} onChange={setUnit} />
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> Recebido agora</label>
        <Button type="submit" disabled={busy} className="w-full">Confirmar venda</Button>
      </form>
    </Modal>
  );
}


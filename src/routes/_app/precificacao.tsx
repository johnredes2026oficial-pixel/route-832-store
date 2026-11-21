import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Field, MoneyField, PageTitle, control } from "@/components/kit";
import { buildScenarios, simulateDiscount } from "@/lib/commerce/calc";
import { formatBRL, formatPct } from "@/lib/commerce/money";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { listProducts } from "@/server/api";

export const Route = createFileRoute("/_app/precificacao")({ component: PricingPage });

function PricingPage() {
  const { user } = useCurrentUserState();
  const products = useQuery({ queryKey: ["products", user?.id, "", false], queryFn: () => listProducts({ data: {} }), enabled: Boolean(user) });
  const [cost, setCost] = useState(0);
  const [freight, setFreight] = useState(0);
  const [fees, setFees] = useState(0);
  const [pack, setPack] = useState(0);
  const [other, setOther] = useState(0);
  const [competitor, setCompetitor] = useState(0);
  const [margin, setMargin] = useState(35);
  const [discount, setDiscount] = useState(10);
  const [picked, setPicked] = useState("");
  const result = useMemo(() => buildScenarios({
    costCents: cost,
    freightCents: freight,
    feesCents: fees,
    packagingCents: pack,
    otherCents: other,
    competitorCents: competitor || null,
    desiredMarginPct: margin,
  }), [cost, freight, fees, pack, other, competitor, margin]);
  const official = result.scenarios[1]?.priceCents ?? 0;
  const sim = simulateDiscount(official, result.costCents, discount);

  return (
    <div>
      <PageTitle title="Precificação" />
      <p className="mb-3 text-sm text-metal">A margem é sobre o preço de venda, não sobre o custo. Nada aqui altera o preço oficial do produto.</p>
      <Field label="Partir de um produto">
        <select className={control} value={picked} onChange={(e) => {
          setPicked(e.target.value);
          const product = products.data?.find((p) => p.id === e.target.value);
          if (product?.avgCostCents != null) setCost(product.avgCostCents);
        }}>
          <option value="">Manual</option>
          {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <MoneyField label="Custo de aquisição" value={cost} onChange={setCost} />
        <MoneyField label="Frete proporcional" value={freight} onChange={setFreight} />
        <MoneyField label="Taxas" value={fees} onChange={setFees} />
        <MoneyField label="Embalagem" value={pack} onChange={setPack} />
        <MoneyField label="Outros custos" value={other} onChange={setOther} />
        <MoneyField label="Preço do concorrente" value={competitor} onChange={setCompetitor} />
      </div>
      <Field label={`Margem desejada: ${margin}%`}>
        <input className="w-full accent-amber" type="range" min={5} max={80} value={margin} onChange={(e) => setMargin(Number(e.target.value))} />
      </Field>
      {result.competitorBelowCost ? <p className="mt-3 rounded-lg border border-danger px-3 py-2 text-sm text-danger">O concorrente está abaixo do seu custo. A sugestão não acompanha esse preço.</p> : null}
      <div className="mt-4 grid gap-3">
        {result.scenarios.map((scene) => (
          <article key={scene.id} className={`rounded-xl border p-4 ${scene.id === "recommended" ? "border-amber bg-amber text-ink" : "border-line bg-raised"}`}>
            <p className="text-xs uppercase tracking-wide">{scene.title}</p>
            <p className="font-display text-4xl tabular-nums">{formatBRL(scene.priceCents)}</p>
            <p className="text-sm">Custo {formatBRL(scene.costCents)} · lucro {formatBRL(scene.profitCents)} · margem {formatPct(scene.marginPct)}</p>
            <p className="mt-1 text-sm">{scene.note}</p>
            {scene.belowCost ? <p className="mt-1 text-sm">Abaixo do custo.</p> : null}
          </article>
        ))}
      </div>
      <section className="mt-4 rounded-xl border border-line p-4">
        <h2 className="font-display text-2xl uppercase">Simular desconto</h2>
        <p className="text-sm text-metal">Sobre o preço recomendado, sem gravar nada.</p>
        <Field label={`Desconto de ${discount}%`}>
          <input className="w-full accent-amber" type="range" min={0} max={70} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
        </Field>
        <p className="mt-2 text-sm">Preço {formatBRL(sim.finalCents)} · lucro {formatBRL(sim.profitCents)} · margem {formatPct(sim.marginPct)}</p>
        {sim.belowCost ? <p className="mt-1 text-sm text-danger">Esse desconto deixa o preço abaixo do custo.</p> : null}
      </section>
    </div>
  );
}

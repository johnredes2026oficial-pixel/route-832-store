/** Pure commercial math. Quantities and money are integers (cents). */

export function allocateByWeight(weights: number[], total: number): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (total === 0) return weights.map(() => 0);
  if (total < 0) throw new Error("Valor negativo");
  const sum = weights.reduce((a, b) => a + b, 0);
  const basis = sum > 0 ? weights : weights.map(() => 1);
  const basisSum = basis.reduce((a, b) => a + b, 0);
  const out = basis.map((w) => Math.floor((total * w) / basisSum));
  let rem = total - out.reduce((a, b) => a + b, 0);
  const order = basis.map((w, i) => ({ w, i })).sort((a, b) => b.w - a.w || a.i - b.i);
  for (let k = 0; k < order.length && rem > 0; k += 1) {
    out[order[k].i] += 1;
    rem -= 1;
  }
  return out;
}

/** Take `take` units out of `qtyLeft` that still carry `valueLeft` cents. Last units absorb the remainder. */
export function takeProportional(valueLeft: number, qtyLeft: number, take: number): number {
  if (take <= 0) return 0;
  if (!Number.isInteger(take) || !Number.isInteger(qtyLeft) || take > qtyLeft || qtyLeft <= 0) {
    throw new Error("Quantidade maior que o saldo");
  }
  if (take === qtyLeft) return valueLeft;
  const portion = Math.round((valueLeft * take) / qtyLeft);
  return Math.min(Math.max(0, portion), valueLeft);
}

export function priceFromMargin(costCents: number, marginPct: number): number {
  if (costCents < 0) throw new Error("Custo inválido");
  if (!(marginPct >= 0) || marginPct >= 95) throw new Error("Margem deve ficar entre 0% e 95%");
  if (marginPct === 0 || costCents === 0) return costCents;
  return Math.round(costCents / (1 - marginPct / 100));
}

export type Scenario = {
  id: "competitive" | "recommended" | "premium";
  title: string;
  priceCents: number;
  costCents: number;
  profitCents: number;
  marginPct: number;
  belowCost: boolean;
  note: string;
};

export function buildScenarios(input: {
  costCents: number;
  freightCents: number;
  feesCents: number;
  packagingCents: number;
  otherCents: number;
  competitorCents: number | null;
  desiredMarginPct: number;
}): { costCents: number; competitorBelowCost: boolean; scenarios: Scenario[] } {
  const cost =
    input.costCents + input.freightCents + input.feesCents + input.packagingCents + input.otherCents;
  const desired = Math.min(80, Math.max(1, input.desiredMarginPct || 0));
  const competitor = input.competitorCents && input.competitorCents > 0 ? input.competitorCents : null;
  const competitorBelowCost = competitor != null && competitor < cost;

  let competitive = priceFromMargin(cost, Math.max(8, desired - 12));
  let note = "Sem preço de concorrente. Margem menor que a desejada, ainda acima do custo.";
  if (competitor != null && !competitorBelowCost) {
    const under = Math.round(competitor * 0.99);
    if (under < cost) {
      competitive = cost;
      note = "99% do concorrente fica abaixo do custo. A sugestão para no custo, sem prejuízo.";
    } else {
      competitive = under;
      note = "Um por cento abaixo do concorrente, sem ficar abaixo do custo.";
    }
  } else if (competitorBelowCost) {
    competitive = priceFromMargin(cost, Math.min(8, desired));
    note = "O concorrente está abaixo do seu custo. A sugestão não acompanha esse preço.";
  }

  const recommended = priceFromMargin(cost, desired);
  const premium = priceFromMargin(cost, Math.min(85, desired + 15));
  const mk = (id: Scenario["id"], title: string, price: number, line: string): Scenario => {
    const profit = price - cost;
    return {
      id,
      title,
      priceCents: price,
      costCents: cost,
      profitCents: profit,
      marginPct: price > 0 ? (profit / price) * 100 : 0,
      belowCost: price < cost,
      note: line,
    };
  };
  return {
    costCents: cost,
    competitorBelowCost,
    scenarios: [
      mk("competitive", "Preço competitivo", competitive, note),
      mk("recommended", "Preço recomendado", recommended, `Margem de ${desired}% sobre o preço de venda.`),
      mk("premium", "Preço com margem maior", premium, "Margem desejada mais 15 pontos, no máximo 85%."),
    ],
  };
}

export function simulateDiscount(priceCents: number, costCents: number, discountPct: number) {
  const pct = Math.min(100, Math.max(0, discountPct));
  const finalCents = Math.round(priceCents * (1 - pct / 100));
  const profit = finalCents - costCents;
  return {
    finalCents,
    profitCents: profit,
    marginPct: finalCents > 0 ? (profit / finalCents) * 100 : 0,
    belowCost: finalCents < costCents,
  };
}

export function averageUnitCost(remainingCost: number, bearing: number, onHand: number): number | null {
  if (onHand <= 0 || bearing <= 0) return null;
  const onHandCost = Math.round((remainingCost * onHand) / bearing);
  return Math.round(onHandCost / onHand);
}

export function warehouseCost(remainingCost: number, bearing: number, warehouseQty: number): number {
  if (warehouseQty <= 0 || bearing <= 0) return 0;
  return Math.round((remainingCost * warehouseQty) / bearing);
}

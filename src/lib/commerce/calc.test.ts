import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allocateByWeight, averageUnitCost, buildScenarios, simulateDiscount, takeProportional } from "./calc.ts";

describe("cálculos", () => {
  it("rateia centavos sem perder resto", () => {
    assert.deepEqual(allocateByWeight([1, 2], 100), [33, 67]);
    assert.equal(allocateByWeight([1, 1], 100).reduce((a, b) => a + b, 0), 100);
  });

  it("a última unidade absorve o resto do custo", () => {
    assert.equal(takeProportional(100, 3, 1), 33);
    assert.equal(takeProportional(67, 2, 1), 34);
    assert.equal(takeProportional(33, 1, 1), 33);
  });

  it("não sugere preço abaixo do custo", () => {
    const built = buildScenarios({
      costCents: 1000,
      freightCents: 0,
      feesCents: 0,
      packagingCents: 0,
      otherCents: 0,
      competitorCents: 500,
      desiredMarginPct: 30,
    });
    assert.equal(built.competitorBelowCost, true);
    assert.ok(built.scenarios.every((s) => s.priceCents >= built.costCents));
    const off = simulateDiscount(2000, 1500, 40);
    assert.equal(off.belowCost, true);
  });

  it("custo médio inteiro", () => {
    assert.equal(averageUnitCost(9100, 6, 6), 1517);
  });
});

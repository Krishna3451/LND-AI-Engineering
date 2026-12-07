import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  amountProblem,
  budgetPosition,
  categorySpend,
  knownCategories,
  spendingByCategory,
  totalSpent,
} from "../src/ledger/arithmetic.js";
import { SEED_BUDGET, SEED_EXPENSES } from "../src/ledger/seed.js";

describe("reference figures from the brief", () => {
  it("adds every seed entry to INR 13,500", () => {
    assert.equal(totalSpent(SEED_EXPENSES), 13500);
  });

  for (const [category, expected] of [
    ["food", 2200],
    ["travel", 1800],
    ["shopping", 5500],
    ["entertainment", 2200],
    ["utilities", 1800],
  ]) {
    it(`totals ${category} to INR ${expected}`, () => {
      assert.equal(categorySpend(SEED_EXPENSES, category).amount, expected);
    });
  }

  it("leaves INR 6,500 of the INR 20,000 budget", () => {
    const position = budgetPosition(SEED_EXPENSES, SEED_BUDGET);
    assert.deepEqual(position, { budget: 20000, spent: 13500, remaining: 6500, usedPct: 67.5, overBudget: false });
  });
});

describe("categorySpend", () => {
  it("ignores case and surrounding spaces in the requested name", () => {
    const result = categorySpend(SEED_EXPENSES, "  FOOD ");
    assert.equal(result.recorded, true);
    assert.equal(result.amount, 2200);
    assert.equal(result.entryCount, 3);
  });

  it("reports zero plus an explanation for a category with no records", () => {
    const result = categorySpend(SEED_EXPENSES, "Rent");
    assert.equal(result.recorded, false);
    assert.equal(result.amount, 0);
    assert.equal(result.category, "rent");
    assert.match(result.note, /Nothing is recorded under "rent"/);
    assert.deepEqual(result.knownCategories, ["entertainment", "food", "shopping", "travel", "utilities"]);
  });

  it("treats every category as unrecorded when there is no data", () => {
    const result = categorySpend([], "food");
    assert.equal(result.recorded, false);
    assert.deepEqual(result.knownCategories, []);
  });
});

describe("spendingByCategory", () => {
  const breakdown = spendingByCategory(SEED_EXPENSES);

  it("accumulates amounts rather than counting rows", () => {
    const shopping = breakdown.categories.find((row) => row.category === "shopping");
    assert.deepEqual(shopping, { category: "shopping", amount: 5500, entryCount: 2, shareOfTotalPct: 40.7 });
  });

  it("orders largest first and breaks ties alphabetically", () => {
    assert.deepEqual(
      breakdown.categories.map((row) => row.category),
      ["shopping", "entertainment", "food", "travel", "utilities"],
    );
  });

  it("names shopping as the single highest and lists both tied lowest categories", () => {
    assert.deepEqual(breakdown.highest, ["shopping"]);
    assert.deepEqual(breakdown.lowest, ["travel", "utilities"]);
  });

  it("keeps the grand total consistent with totalSpent", () => {
    assert.equal(breakdown.total, totalSpent(SEED_EXPENSES));
  });

  it("returns an empty shape for no data", () => {
    assert.deepEqual(spendingByCategory([]), { total: 0, categories: [], highest: [], lowest: [] });
  });
});

describe("budgetPosition with a planned purchase", () => {
  it("flags INR 8,000 as exceeding the budget by INR 1,500", () => {
    const { plannedSpend } = budgetPosition(SEED_EXPENSES, SEED_BUDGET, 8000);
    assert.deepEqual(plannedSpend, { amount: 8000, remainingAfter: -1500, fitsBudget: false, exceedsBy: 1500 });
  });

  it("accepts a purchase that uses exactly the remaining balance", () => {
    const { plannedSpend } = budgetPosition(SEED_EXPENSES, SEED_BUDGET, 6500);
    assert.equal(plannedSpend.fitsBudget, true);
    assert.equal(plannedSpend.remainingAfter, 0);
    assert.equal(plannedSpend.exceedsBy, 0);
  });

  it("rejects a non-positive planned amount", () => {
    assert.throws(() => budgetPosition(SEED_EXPENSES, SEED_BUDGET, 0), RangeError);
  });

  it("reports a negative balance once spending passes the budget", () => {
    const position = budgetPosition([{ id: 1, category: "travel", amount: 25000 }], SEED_BUDGET);
    assert.equal(position.remaining, -5000);
    assert.equal(position.overBudget, true);
    assert.equal(position.usedPct, 125);
  });

  it("uses whole paise so decimal amounts do not drift", () => {
    const entries = [
      { id: 1, category: "food", amount: 0.1 },
      { id: 2, category: "food", amount: 0.2 },
    ];
    assert.equal(totalSpent(entries), 0.3);
    assert.equal(budgetPosition(entries, 1).remaining, 0.7);
  });
});

describe("amountProblem and knownCategories", () => {
  it("accepts positive finite numbers only", () => {
    assert.equal(amountProblem(250), null);
    for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY, "500", 0.001]) {
      assert.notEqual(amountProblem(bad), null, `expected ${String(bad)} to be rejected`);
    }
  });

  it("lists each category once, sorted", () => {
    assert.deepEqual(knownCategories(SEED_EXPENSES), ["entertainment", "food", "shopping", "travel", "utilities"]);
  });
});

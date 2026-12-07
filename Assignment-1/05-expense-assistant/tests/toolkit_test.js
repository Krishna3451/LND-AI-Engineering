import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { APPROVAL_FLAG, MEMORY_ONLY_NOTICE, buildToolkit } from "../src/agent/toolkit.js";
import { openLedger } from "../src/ledger/book.js";

let ledger;
let tools;
const pick = (name) => tools.find((entry) => entry.name === name);
const approved = { configurable: { [APPROVAL_FLAG]: true } };

beforeEach(() => {
  ledger = openLedger();
  tools = buildToolkit(ledger);
});

describe("toolkit registration", () => {
  it("exposes the four required tools plus add_expense, each with a Zod schema", () => {
    assert.deepEqual(tools.map((entry) => entry.name), [
      "get_total_expenses",
      "get_category_expenses",
      "get_expense_breakdown",
      "get_budget_status",
      "add_expense",
    ]);
    for (const entry of tools) {
      assert.equal(typeof entry.schema.safeParse, "function", `${entry.name} needs a Zod schema`);
      assert.ok(entry.description.length > 20);
    }
  });
});

describe("read-only tools", () => {
  it("get_total_expenses returns INR 13,500", async () => {
    assert.deepEqual(await pick("get_total_expenses").invoke({}), { currency: "INR", totalSpent: 13500, entryCount: 10 });
  });

  it("get_category_expenses returns INR 2,200 for food", async () => {
    const result = await pick("get_category_expenses").invoke({ category: "food" });
    assert.equal(result.amount, 2200);
    assert.equal(result.recorded, true);
  });

  it("get_category_expenses marks rent as unrecorded", async () => {
    const result = await pick("get_category_expenses").invoke({ category: "rent" });
    assert.equal(result.recorded, false);
    assert.equal(result.amount, 0);
    assert.ok(result.knownCategories.includes("utilities"));
  });

  it("get_expense_breakdown puts shopping on top at INR 5,500", async () => {
    const result = await pick("get_expense_breakdown").invoke({});
    assert.deepEqual(result.highest, ["shopping"]);
    assert.equal(result.categories[0].amount, 5500);
    assert.equal(result.total, 13500);
  });

  it("get_budget_status reports INR 6,500 remaining", async () => {
    const result = await pick("get_budget_status").invoke({});
    assert.equal(result.remaining, 6500);
    assert.equal(result.plannedSpend, undefined);
  });

  it("get_budget_status says INR 8,000 more would exceed the budget by INR 1,500", async () => {
    const result = await pick("get_budget_status").invoke({ plannedSpend: 8000 });
    assert.equal(result.plannedSpend.fitsBudget, false);
    assert.equal(result.plannedSpend.exceedsBy, 1500);
  });

  it("get_budget_status returns an error object for a negative planned amount", async () => {
    const result = await pick("get_budget_status").invoke({ plannedSpend: -100 });
    assert.match(result.error, /greater than zero/);
  });

  it("does not change the ledger", async () => {
    for (const name of ["get_total_expenses", "get_expense_breakdown", "get_budget_status"]) {
      await pick(name).invoke({});
    }
    await pick("get_category_expenses").invoke({ category: "food" });
    assert.equal(ledger.entries().length, 10);
  });
});

describe("add_expense", () => {
  it("refuses to write without approval from the request", async () => {
    const result = await pick("add_expense").invoke({ category: "food", amount: 300 });
    assert.equal(result.saved, false);
    assert.equal(result.reason, "not_authorized");
    assert.match(result.howToApprove, /"authorizeAddExpense": true/);
    assert.equal(ledger.entries().length, 10);
  });

  it("treats a non-boolean approval value as missing", async () => {
    const result = await pick("add_expense").invoke(
      { category: "food", amount: 300 },
      { configurable: { [APPROVAL_FLAG]: "true" } },
    );
    assert.equal(result.saved, false);
  });

  it("writes when approved and returns recalculated figures", async () => {
    const result = await pick("add_expense").invoke({ category: "Food", amount: 300 }, approved);
    assert.equal(result.saved, true);
    assert.deepEqual(result.entry, { id: 11, category: "food", amount: 300 });
    assert.equal(result.categoryTotal, 2500);
    assert.equal(result.budget.spent, 13800);
    assert.equal(result.budget.remaining, 6200);
    assert.equal(result.notice, MEMORY_ONLY_NOTICE);
    assert.equal((await pick("get_total_expenses").invoke({})).totalSpent, 13800);
  });

  it("rejects a non-positive amount even when approved", async () => {
    const result = await pick("add_expense").invoke({ category: "food", amount: 0 }, approved);
    assert.equal(result.saved, false);
    assert.match(result.reason, /greater than zero/);
    assert.equal(ledger.entries().length, 10);
  });

  it("can open a brand new category", async () => {
    await pick("add_expense").invoke({ category: "health", amount: 650 }, approved);
    const health = await pick("get_category_expenses").invoke({ category: "health" });
    assert.equal(health.amount, 650);
  });
});

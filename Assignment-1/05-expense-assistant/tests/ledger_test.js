import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openLedger } from "../src/ledger/book.js";
import { SEED_EXPENSES } from "../src/ledger/seed.js";

describe("openLedger", () => {
  it("starts from the seed data and hands out copies", () => {
    const ledger = openLedger();
    const rows = ledger.entries();
    rows[0].amount = 999999;
    assert.equal(ledger.entries()[0].amount, 450);
    assert.equal(ledger.budget(), 20000);
  });

  it("appends a normalised entry with the next id without touching the seed", () => {
    const ledger = openLedger();
    const entry = ledger.append({ category: "  Food ", amount: 120.456 });
    assert.deepEqual(entry, { id: 11, category: "food", amount: 120.46 });
    assert.equal(ledger.entries().length, 11);
    assert.equal(SEED_EXPENSES.length, 10);
  });

  it("keeps separate ledgers independent", () => {
    const first = openLedger();
    const second = openLedger();
    first.append({ category: "food", amount: 10 });
    assert.equal(second.entries().length, 10);
  });

  for (const [label, input] of [
    ["a zero amount", { category: "food", amount: 0 }],
    ["a negative amount", { category: "food", amount: -40 }],
    ["an infinite amount", { category: "food", amount: Number.POSITIVE_INFINITY }],
    ["a numeric string amount", { category: "food", amount: "40" }],
    ["an empty category", { category: "   ", amount: 40 }],
    ["a category with digits", { category: "food2", amount: 40 }],
  ]) {
    it(`refuses ${label}`, () => {
      const ledger = openLedger();
      assert.throws(() => ledger.append(input), RangeError);
      assert.equal(ledger.entries().length, 10);
    });
  }
});

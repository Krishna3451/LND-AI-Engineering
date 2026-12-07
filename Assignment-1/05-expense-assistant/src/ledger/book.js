import { amountProblem, canonicalCategory, roundToPaise } from "./arithmetic.js";
import { SEED_BUDGET, SEED_EXPENSES } from "./seed.js";

const CATEGORY_SHAPE = /^[a-z][a-z ]{1,29}$/;

export const categoryProblem = (category) =>
  CATEGORY_SHAPE.test(canonicalCategory(category)) ? null : "category must be 2-30 letters (spaces allowed)";

export const openLedger = ({ entries = SEED_EXPENSES, budget = SEED_BUDGET } = {}) => {
  const rows = entries.map((entry) => ({ ...entry }));

  const append = ({ category, amount }) => {
    const problem = amountProblem(amount) ?? categoryProblem(category);
    if (problem) throw new RangeError(problem);
    const entry = {
      id: rows.reduce((max, row) => Math.max(max, row.id), 0) + 1,
      category: canonicalCategory(category),
      amount: roundToPaise(amount),
    };
    rows.push(entry);
    return { ...entry };
  };

  return {
    budget: () => budget,
    entries: () => rows.map((row) => ({ ...row })),
    append,
  };
};

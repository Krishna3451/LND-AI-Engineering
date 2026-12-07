export const CURRENCY = "INR";

const toPaise = (rupees) => Math.round(rupees * 100);
const toRupees = (paise) => paise / 100;
const percentOf = (part, whole) => (whole > 0 ? Math.round((part * 1000) / whole) / 10 : null);

export const canonicalCategory = (name) => String(name ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export const amountProblem = (amount) => {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "amount must be a finite number";
  if (amount <= 0) return "amount must be greater than zero";
  if (toPaise(amount) < 1) return "amount must be at least INR 0.01";
  return null;
};

export const knownCategories = (entries) =>
  [...new Set(entries.map((entry) => canonicalCategory(entry.category)))].sort();

export const totalSpent = (entries) =>
  toRupees(entries.reduce((paise, entry) => paise + toPaise(entry.amount), 0));

export const categorySpend = (entries, requested) => {
  const category = canonicalCategory(requested);
  const matching = entries.filter((entry) => canonicalCategory(entry.category) === category);
  if (matching.length === 0) {
    return {
      category,
      recorded: false,
      amount: 0,
      entryCount: 0,
      note: `Nothing is recorded under "${category}" this month.`,
      knownCategories: knownCategories(entries),
    };
  }
  return { category, recorded: true, amount: totalSpent(matching), entryCount: matching.length };
};

export const spendingByCategory = (entries) => {
  const buckets = new Map();
  for (const entry of entries) {
    const key = canonicalCategory(entry.category);
    const bucket = buckets.get(key) ?? { paise: 0, entryCount: 0 };
    buckets.set(key, { paise: bucket.paise + toPaise(entry.amount), entryCount: bucket.entryCount + 1 });
  }

  const totalPaise = [...buckets.values()].reduce((sum, bucket) => sum + bucket.paise, 0);
  const categories = [...buckets]
    .map(([category, { paise, entryCount }]) => ({
      category,
      amount: toRupees(paise),
      entryCount,
      shareOfTotalPct: percentOf(paise, totalPaise) ?? 0,
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  const namesAt = (amount) => categories.filter((row) => row.amount === amount).map((row) => row.category);
  return {
    total: toRupees(totalPaise),
    categories,
    highest: categories.length ? namesAt(categories[0].amount) : [],
    lowest: categories.length ? namesAt(categories.at(-1).amount) : [],
  };
};

export const budgetPosition = (entries, budget, plannedSpend) => {
  const budgetPaise = toPaise(budget);
  const spentPaise = toPaise(totalSpent(entries));
  const leftPaise = budgetPaise - spentPaise;
  const position = {
    budget: toRupees(budgetPaise),
    spent: toRupees(spentPaise),
    remaining: toRupees(leftPaise),
    usedPct: percentOf(spentPaise, budgetPaise),
    overBudget: leftPaise < 0,
  };
  if (plannedSpend === undefined) return position;

  const problem = amountProblem(plannedSpend);
  if (problem) throw new RangeError(`plannedSpend: ${problem}`);
  const afterPaise = leftPaise - toPaise(plannedSpend);
  return {
    ...position,
    plannedSpend: {
      amount: toRupees(toPaise(plannedSpend)),
      remainingAfter: toRupees(afterPaise),
      fitsBudget: afterPaise >= 0,
      exceedsBy: afterPaise < 0 ? toRupees(-afterPaise) : 0,
    },
  };
};

export const roundToPaise = (amount) => toRupees(toPaise(amount));

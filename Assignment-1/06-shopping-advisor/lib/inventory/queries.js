import { CATALOGUE } from "./products.js";

const CATEGORY_ALIASES = new Map([
  ["laptop", "laptop"],
  ["laptops", "laptop"],
  ["notebook", "laptop"],
  ["notebooks", "laptop"],
  ["accessory", "accessories"],
  ["accessories", "accessories"],
]);

const wordsOf = (text) => String(text ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? [];

export const ramInGB = (label) => {
  const match = /^\s*(\d+)\s*gb\s*$/i.exec(typeof label === "string" ? label : "");
  return match ? Number(match[1]) : null;
};

export const canonicalCategory = (raw) => CATEGORY_ALIASES.get(String(raw ?? "").trim().toLowerCase()) ?? null;

export const toListing = (item) => ({
  name: item.name,
  category: item.category,
  storePriceINR: item.price,
  ...(item.ram ? { ram: item.ram } : {}),
  unitsInStock: item.stock,
  purchasableNow: item.stock > 0,
});

const candidatesFor = (query, items) => {
  const wanted = wordsOf(query);
  if (wanted.length === 0) return [];

  const joined = wanted.join("");
  const exact = items.filter((item) => wordsOf(item.name).join("") === joined);
  if (exact.length > 0) return exact;

  return items.filter((item) => {
    const own = wordsOf(item.name);
    return wanted.every((word) => own.includes(word)) || own.every((word) => wanted.includes(word));
  });
};

export const resolveProduct = (query, items = CATALOGUE) => {
  const candidates = candidatesFor(query, items);
  if (candidates.length === 1) return { status: "found", query, product: toListing(candidates[0]) };
  if (candidates.length > 1) return { status: "ambiguous", query, candidates: candidates.map((item) => item.name) };
  return { status: "not_found", query, storeSells: items.map((item) => item.name) };
};

export const filterCatalogue = ({ category, maxPrice, minRamGB }, items = CATALOGUE) => {
  const target = canonicalCategory(category);
  if (!target) {
    return { status: "unknown_category", category, knownCategories: [...new Set(items.map((item) => item.category))] };
  }

  const matches = items
    .filter((item) => item.category === target)
    .filter((item) => maxPrice === undefined || item.price <= maxPrice)
    .filter((item) => minRamGB === undefined || (ramInGB(item.ram) ?? 0) >= minRamGB)
    .map(toListing);

  return {
    status: "ok",
    criteria: { category: target, maxPriceINR: maxPrice ?? null, minRamGB: minRamGB ?? null },
    matchCount: matches.length,
    inStock: matches.filter((listing) => listing.purchasableNow),
    outOfStock: matches.filter((listing) => !listing.purchasableNow),
  };
};

export const availabilityOf = (query, items = CATALOGUE) => {
  const lookup = resolveProduct(query, items);
  if (lookup.status !== "found") return lookup;

  const { name, unitsInStock, purchasableNow } = lookup.product;
  return {
    status: "found",
    query,
    name,
    unitsInStock,
    availability: purchasableNow ? "in stock" : "out of stock",
    canBuyNow: purchasableNow,
  };
};

const mergePicks = (picks) => {
  const merged = new Map();
  for (const { product, quantity } of picks) {
    const previous = merged.get(product.name);
    merged.set(product.name, { product, quantity: (previous?.quantity ?? 0) + quantity });
  }
  return [...merged.values()];
};

export const quoteBundle = ({ items: picks, budget }, items = CATALOGUE) => {
  const lookups = picks.map((pick) => ({ quantity: pick.quantity ?? 1, lookup: resolveProduct(pick.productName, items) }));

  const problems = lookups
    .filter(({ lookup }) => lookup.status !== "found")
    .map(({ lookup }) => lookup);
  if (problems.length > 0) return { status: "unresolved", problems };

  const lines = mergePicks(lookups.map(({ quantity, lookup }) => ({ product: lookup.product, quantity }))).map(
    ({ product, quantity }) => ({
      name: product.name,
      quantity,
      unitPriceINR: product.storePriceINR,
      lineTotalINR: product.storePriceINR * quantity,
      unitsInStock: product.unitsInStock,
      enoughStock: product.unitsInStock >= quantity,
    }),
  );
  const totalINR = lines.reduce((sum, line) => sum + line.lineTotalINR, 0);
  const everythingAvailable = lines.every((line) => line.enoughStock);

  if (budget === undefined) return { status: "priced", totalINR, everythingAvailable, lines };
  const fitsBudget = totalINR <= budget;
  return {
    status: "priced",
    totalINR,
    budgetINR: budget,
    fitsBudget,
    ...(fitsBudget ? { leftoverINR: budget - totalINR } : { overBudgetByINR: totalINR - budget }),
    everythingAvailable,
    lines,
  };
};

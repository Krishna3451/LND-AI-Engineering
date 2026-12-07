import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildStoreTools } from "../lib/agent/storeTools.js";
import { createMarketSearch, MARKET_SEARCH_DESCRIPTION } from "../lib/agent/marketSearch.js";

const toolbox = Object.fromEntries(buildStoreTools().map((storeTool) => [storeTool.name, storeTool]));
const run = async (name, args) => JSON.parse(await toolbox[name].invoke(args));

describe("store tool registry", () => {
  it("exposes the three required tools plus the bundle quote tool", () => {
    assert.deepEqual(Object.keys(toolbox), ["search_product", "filter_products", "check_stock", "quote_bundle"]);
  });

  it("tags every store answer with its source so it is never confused with web data", async () => {
    const result = await run("search_product", { productName: "MacBook Air" });
    assert.match(result.source, /store catalogue/);
  });
});

describe("search_product", () => {
  it("returns the MacBook Air store price of INR 90,000", async () => {
    const result = await run("search_product", { productName: "macbook air" });
    assert.equal(result.status, "found");
    assert.equal(result.product.storePriceINR, 90000);
  });

  it("returns not_found for a product the shop does not sell", async () => {
    assert.equal((await run("search_product", { productName: "Pixel 9" })).status, "not_found");
  });

  it("rejects a missing or one-character product name", async () => {
    await assert.rejects(toolbox.search_product.invoke({}));
    await assert.rejects(toolbox.search_product.invoke({ productName: " x " }));
  });
});

describe("filter_products", () => {
  it("splits laptops within INR 60,000 into in-stock and out-of-stock lists", async () => {
    const result = await run("filter_products", { category: "laptop", maxPrice: 60000 });
    assert.deepEqual(
      result.inStock.map((listing) => listing.name),
      ["Lenovo IdeaPad", "ASUS Vivobook"],
    );
    assert.deepEqual(
      result.outOfStock.map((listing) => [listing.name, listing.unitsInStock]),
      [["Dell Inspiron", 0]],
    );
  });

  it("accepts the optional fields being left out", async () => {
    assert.equal((await run("filter_products", { category: "accessories" })).matchCount, 2);
  });

  it("rejects negative budgets, non-finite budgets and fractional or zero RAM", async () => {
    await assert.rejects(toolbox.filter_products.invoke({ category: "laptop", maxPrice: -1 }));
    await assert.rejects(toolbox.filter_products.invoke({ category: "laptop", maxPrice: Infinity }));
    await assert.rejects(toolbox.filter_products.invoke({ category: "laptop", minRamGB: 7.5 }));
    await assert.rejects(toolbox.filter_products.invoke({ category: "laptop", minRamGB: 0 }));
    await assert.rejects(toolbox.filter_products.invoke({ maxPrice: 50000 }));
  });
});

describe("check_stock", () => {
  it("reports Dell Inspiron as out of stock", async () => {
    const result = await run("check_stock", { productName: "Dell Inspiron" });
    assert.equal(result.availability, "out of stock");
    assert.equal(result.canBuyNow, false);
  });

  it("reports ASUS Vivobook as in stock with 5 units", async () => {
    const result = await run("check_stock", { productName: "ASUS Vivobook" });
    assert.equal(result.unitsInStock, 5);
    assert.equal(result.canBuyNow, true);
  });
});

describe("quote_bundle", () => {
  it("adds a laptop and two accessories and compares with the budget", async () => {
    const result = await run("quote_bundle", {
      items: [{ productName: "Lenovo IdeaPad" }, { productName: "Mechanical Keyboard", quantity: 2 }],
      budget: 50000,
    });
    assert.equal(result.totalINR, 52000);
    assert.equal(result.fitsBudget, false);
    assert.equal(result.overBudgetByINR, 2000);
  });

  it("rejects an empty selection, zero quantity and a negative budget", async () => {
    await assert.rejects(toolbox.quote_bundle.invoke({ items: [] }));
    await assert.rejects(toolbox.quote_bundle.invoke({ items: [{ productName: "Logitech Mouse", quantity: 0 }] }));
    await assert.rejects(toolbox.quote_bundle.invoke({ items: [{ productName: "Logitech Mouse" }], budget: -5 }));
  });
});

describe("market search (Tavily)", () => {
  it("keeps the tavily_search name and carries a store-vs-market description", () => {
    const search = createMarketSearch({ apiKey: "placeholder-key" });
    assert.equal(search.name, "tavily_search");
    assert.equal(search.description, MARKET_SEARCH_DESCRIPTION);
    assert.equal(search.maxResults, 5);
  });
});

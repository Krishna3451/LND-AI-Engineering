import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CATALOGUE } from "../lib/inventory/products.js";
import {
  availabilityOf,
  canonicalCategory,
  filterCatalogue,
  quoteBundle,
  ramInGB,
  resolveProduct,
} from "../lib/inventory/queries.js";

const names = (listings) => listings.map((listing) => listing.name);

describe("catalogue data", () => {
  it("holds the six starter products and cannot be mutated", () => {
    assert.equal(CATALOGUE.length, 6);
    assert.ok(Object.isFrozen(CATALOGUE));
    assert.throws(() => {
      CATALOGUE[0].price = 1;
    }, TypeError);
  });
});

describe("ramInGB", () => {
  it("reads whole-number GB labels with or without a space", () => {
    assert.equal(ramInGB("8GB"), 8);
    assert.equal(ramInGB("16 gb"), 16);
  });

  it("returns null for missing or unrecognised labels", () => {
    assert.equal(ramInGB(undefined), null);
    assert.equal(ramInGB("lots"), null);
    assert.equal(ramInGB(16), null);
  });
});

describe("canonicalCategory", () => {
  it("maps singular, plural and synonym spellings", () => {
    assert.equal(canonicalCategory(" Laptops "), "laptop");
    assert.equal(canonicalCategory("notebook"), "laptop");
    assert.equal(canonicalCategory("accessory"), "accessories");
  });

  it("returns null for categories the shop does not carry", () => {
    assert.equal(canonicalCategory("phones"), null);
  });
});

describe("resolveProduct", () => {
  it("matches regardless of case, spacing and punctuation", () => {
    const result = resolveProduct("mac-book  AIR");
    assert.equal(result.status, "found");
    assert.equal(result.product.name, "MacBook Air");
    assert.equal(result.product.storePriceINR, 90000);
  });

  it("matches a single brand word and a longer descriptive query", () => {
    assert.equal(resolveProduct("vivobook").product.name, "ASUS Vivobook");
    assert.equal(resolveProduct("Apple MacBook Air 13 inch").product.name, "MacBook Air");
  });

  it("reports ambiguity instead of guessing", () => {
    const shelf = [
      { name: "Galaxy Tab", category: "tablet", price: 1, stock: 1 },
      { name: "Galaxy Phone", category: "phone", price: 2, stock: 1 },
    ];
    assert.deepEqual(resolveProduct("galaxy", shelf), {
      status: "ambiguous",
      query: "galaxy",
      candidates: ["Galaxy Tab", "Galaxy Phone"],
    });
  });

  it("returns not_found with the list of products the shop sells", () => {
    const result = resolveProduct("Surface Pro");
    assert.equal(result.status, "not_found");
    assert.equal(result.storeSells.length, 6);
    assert.equal(resolveProduct("  ").status, "not_found");
  });
});

describe("filterCatalogue", () => {
  it("treats maxPrice as inclusive (Dell at exactly 60,000 is kept)", () => {
    const result = filterCatalogue({ category: "laptops", maxPrice: 60000 });
    assert.deepEqual(names(result.inStock), ["Lenovo IdeaPad", "ASUS Vivobook"]);
    assert.deepEqual(names(result.outOfStock), ["Dell Inspiron"]);
    assert.equal(result.matchCount, 3);
  });

  it("drops products one rupee over the limit", () => {
    const result = filterCatalogue({ category: "laptop", maxPrice: 54999 });
    assert.deepEqual(names(result.inStock), ["Lenovo IdeaPad"]);
  });

  it("combines budget and RAM so only ASUS Vivobook is buyable", () => {
    const result = filterCatalogue({ category: "laptop", maxPrice: 60000, minRamGB: 16 });
    assert.deepEqual(names(result.inStock), ["ASUS Vivobook"]);
    assert.deepEqual(names(result.outOfStock), ["Dell Inspiron"]);
  });

  it("returns nothing when no laptop has enough RAM", () => {
    const result = filterCatalogue({ category: "laptop", minRamGB: 32 });
    assert.equal(result.matchCount, 0);
  });

  it("excludes accessories when a RAM minimum is given because they have no RAM spec", () => {
    assert.equal(filterCatalogue({ category: "accessories", minRamGB: 1 }).matchCount, 0);
    assert.equal(filterCatalogue({ category: "accessories" }).matchCount, 2);
  });

  it("flags unknown categories and lists the real ones", () => {
    assert.deepEqual(filterCatalogue({ category: "tv" }), {
      status: "unknown_category",
      category: "tv",
      knownCategories: ["laptop", "accessories"],
    });
  });
});

describe("availabilityOf", () => {
  it("says Dell Inspiron is out of stock and cannot be bought now", () => {
    assert.deepEqual(availabilityOf("dell inspiron"), {
      status: "found",
      query: "dell inspiron",
      name: "Dell Inspiron",
      unitsInStock: 0,
      availability: "out of stock",
      canBuyNow: false,
    });
  });

  it("reports units for an in-stock product and passes through not_found", () => {
    assert.equal(availabilityOf("Logitech Mouse").unitsInStock, 20);
    assert.equal(availabilityOf("iPad").status, "not_found");
  });
});

describe("quoteBundle", () => {
  it("prices a laptop plus accessories exactly at a 60,000 budget", () => {
    const quote = quoteBundle({
      items: [{ productName: "ASUS Vivobook" }, { productName: "mouse" }, { productName: "keyboard" }],
      budget: 60000,
    });
    assert.equal(quote.totalINR, 60000);
    assert.equal(quote.fitsBudget, true);
    assert.equal(quote.leftoverINR, 0);
    assert.equal(quote.everythingAvailable, true);
  });

  it("multiplies quantities and merges repeated products into one line", () => {
    const quote = quoteBundle({
      items: [
        { productName: "Logitech Mouse", quantity: 2 },
        { productName: "logitech mouse", quantity: 1 },
      ],
    });
    assert.deepEqual(quote.lines, [
      { name: "Logitech Mouse", quantity: 3, unitPriceINR: 1500, lineTotalINR: 4500, unitsInStock: 20, enoughStock: true },
    ]);
    assert.equal(quote.fitsBudget, undefined);
  });

  it("reports how far over budget and flags out-of-stock or short-stock items", () => {
    const quote = quoteBundle({
      items: [{ productName: "Dell Inspiron" }, { productName: "MacBook Air", quantity: 4 }],
      budget: 100000,
    });
    assert.equal(quote.totalINR, 420000);
    assert.equal(quote.fitsBudget, false);
    assert.equal(quote.overBudgetByINR, 320000);
    assert.equal(quote.everythingAvailable, false);
    assert.deepEqual(
      quote.lines.map((line) => line.enoughStock),
      [false, false],
    );
  });

  it("refuses to total a bundle that contains unknown products", () => {
    const quote = quoteBundle({ items: [{ productName: "ASUS Vivobook" }, { productName: "Webcam" }], budget: 60000 });
    assert.equal(quote.status, "unresolved");
    assert.equal(quote.totalINR, undefined);
    assert.equal(quote.problems[0].query, "Webcam");
  });
});

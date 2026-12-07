import { tool } from "langchain";
import { z } from "zod";
import { CATALOGUE } from "../inventory/products.js";
import { availabilityOf, filterCatalogue, quoteBundle, resolveProduct } from "../inventory/queries.js";

const STORE_SOURCE = "store catalogue (fictional prices in INR)";

const asStoreEvidence = (payload) => JSON.stringify({ source: STORE_SOURCE, ...payload });

const productName = z
  .string()
  .trim()
  .min(2, "productName needs at least 2 characters")
  .max(80)
  .describe("Product name as the shopper wrote it, e.g. 'macbook air' or 'Vivobook'");

const budgetINR = z.number().nonnegative("amounts in INR cannot be negative");

export const buildStoreTools = (items = CATALOGUE) => [
  tool(({ productName: query }) => asStoreEvidence(resolveProduct(query, items)), {
    name: "search_product",
    description:
      "Exact store lookup for ONE named product. Returns its store price (INR), category, RAM and stock. " +
      "status is 'found', 'ambiguous' (several products match; ask the shopper) or 'not_found' (the store does not sell it).",
    schema: z.object({ productName }),
  }),

  tool((criteria) => asStoreEvidence(filterCatalogue(criteria, items)), {
    name: "filter_products",
    description:
      "Lists store products in a category, optionally capped by an inclusive maximum price and a minimum RAM. " +
      "Results are split into inStock and outOfStock so out-of-stock matches can be disclosed but never offered as buyable.",
    schema: z.object({
      category: z.string().trim().min(1).max(40).describe("Store category: 'laptop' or 'accessories' (plurals are fine)"),
      maxPrice: budgetINR.optional().describe("Highest acceptable store price in INR; a price equal to this is included"),
      minRamGB: z
        .number()
        .int("minRamGB must be a whole number of GB")
        .min(1)
        .max(256)
        .optional()
        .describe("Minimum RAM in GB, e.g. 16. Products without a RAM spec (accessories) never match"),
    }),
  }),

  tool(({ productName: query }) => asStoreEvidence(availabilityOf(query, items)), {
    name: "check_stock",
    description:
      "Store availability for ONE named product: units in stock and whether it can be bought now. " +
      "Web search cannot answer this; only this tool knows store stock.",
    schema: z.object({ productName }),
  }),

  tool((order) => asStoreEvidence(quoteBundle(order, items)), {
    name: "quote_bundle",
    description:
      "Adds up the store price of several products with quantities and compares the total with an optional budget (inclusive). " +
      "Use it for every combined-price or 'fits my budget' question instead of doing the maths yourself.",
    schema: z.object({
      items: z
        .array(
          z.object({
            productName,
            quantity: z.number().int().min(1).max(20).optional().describe("How many units; defaults to 1"),
          }),
        )
        .min(1, "pick at least one product")
        .max(10),
      budget: budgetINR.optional().describe("Shopper's total budget in INR"),
    }),
  }),
];

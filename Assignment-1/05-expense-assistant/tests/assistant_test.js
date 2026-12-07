import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fakeModel } from "@langchain/core/testing";
import { AIMessage, ToolMessage } from "langchain";
import { createExpenseAssistant } from "../src/agent/assistant.js";
import { describeToolRun } from "../src/agent/audit.js";
import { openLedger } from "../src/ledger/book.js";

const setup = (model) => {
  const lines = [];
  const ledger = openLedger();
  const assistant = createExpenseAssistant({ model, ledger, log: (line) => lines.push(line) });
  return { assistant, ledger, lines };
};

const toolResults = (model) =>
  model.calls.at(-1).messages.filter((message) => ToolMessage.isInstance(message)).map((message) => JSON.parse(message.content));

describe("expense assistant agent (scripted model, no network)", () => {
  it("runs two tools for a combined question and returns only the final text", async () => {
    const model = fakeModel()
      .respondWithTools([
        { name: "get_expense_breakdown", args: {} },
        { name: "get_budget_status", args: {} },
      ])
      .respond(new AIMessage("Shopping leads at INR 5,500 and INR 6,500 of your budget is left."));
    const { assistant, lines } = setup(model);

    const reply = await assistant.ask({ prompt: "Where does most of my money go, and what's left?" });

    assert.equal(reply, "Shopping leads at INR 5,500 and INR 6,500 of your budget is left.");
    const [breakdown, budget] = toolResults(model);
    assert.deepEqual(breakdown.highest, ["shopping"]);
    assert.equal(budget.remaining, 6500);
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^\[tool\] get_expense_breakdown called with \{\} returned \{.*"total":13500/);
    assert.match(lines[1], /^\[tool\] get_budget_status called with \{\} returned .*"remaining":6500/);
  });

  it("feeds the JavaScript affordability result back to the model", async () => {
    const model = fakeModel()
      .respondWithTools([{ name: "get_budget_status", args: { plannedSpend: 8000 } }])
      .respond(new AIMessage("That would put you INR 1,500 over budget."));
    const { assistant, lines } = setup(model);

    await assistant.ask({ prompt: "Is an extra 8k purchase okay this month?" });

    const [budget] = toolResults(model);
    assert.deepEqual(budget.plannedSpend, { amount: 8000, remainingAfter: -1500, fitsBudget: false, exceedsBy: 1500 });
    assert.match(lines[0], /get_budget_status called with \{"plannedSpend":8000\}/);
  });

  it("keeps the ledger unchanged when the request did not authorize a write", async () => {
    const model = fakeModel()
      .respondWithTools([{ name: "add_expense", args: { category: "food", amount: 400 } }])
      .respond(new AIMessage("Nothing was saved yet."));
    const { assistant, ledger } = setup(model);

    await assistant.ask({ prompt: "Log 400 for snacks under food" });

    assert.equal(toolResults(model)[0].reason, "not_authorized");
    assert.equal(ledger.entries().length, 10);
  });

  it("writes to the ledger when the request carries authorizeAddExpense", async () => {
    const model = fakeModel()
      .respondWithTools([{ name: "add_expense", args: { category: "food", amount: 400 } }])
      .respond(new AIMessage("Saved."));
    const { assistant, ledger } = setup(model);

    await assistant.ask({ prompt: "Log 400 for snacks under food", authorizeAddExpense: true });

    assert.equal(toolResults(model)[0].saved, true);
    assert.equal(ledger.entries().at(-1).amount, 400);
  });

  it("returns null when the model ends without any text", async () => {
    const model = fakeModel().respond(new AIMessage(""));
    const { assistant } = setup(model);
    assert.equal(await assistant.ask({ prompt: "Hello?" }), null);
  });

  it("lets model failures propagate to the caller", async () => {
    const model = fakeModel().alwaysThrow(new Error("upstream exploded"));
    const { assistant } = setup(model);
    await assert.rejects(assistant.ask({ prompt: "How much have I spent?" }), /upstream exploded/);
  });
});

describe("describeToolRun", () => {
  it("formats a readable single line", () => {
    assert.equal(
      describeToolRun({ name: "get_category_expenses", args: { category: "rent" }, outcome: "{}", elapsedMs: 3 }),
      '[tool] get_category_expenses called with {"category":"rent"} returned {} in 3 ms',
    );
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakeModel } from "@langchain/core/testing";
import { AIMessage } from "langchain";
import { buildScout, finalAnswer, runScout } from "../app/scout.js";
import { SEARCH_TOOL } from "../app/searchLedger.js";
import { fakeTavily, posting, recordingLog, sampleProfile } from "./support.js";

const keyIn = (messages) => messages.findLast((message) => message.type === "tool")?.content.match(/\[(S:[0-9a-f]{6})\]/)?.[1];

const scoutWith = (model, search) => buildScout({ model, searchTool: search.tool, log: recordingLog() });

const searchThenAnswer = (answer) =>
  fakeModel()
    .respondWithTools([{ name: SEARCH_TOOL, args: { query: "data analyst entry level Toronto" } }])
    .respond((messages) => new AIMessage(answer(keyIn(messages))));

describe("runScout", () => {
  it("returns only the final report, with resolved citations and a Sources list", async () => {
    const search = fakeTavily(() => ({ results: [posting("toronto-analyst", "Data Analyst roles in Toronto")] }));
    const model = searchThenAnswer((key) => `## Market snapshot\n- Observed: SQL is standard [${key}]`);

    const result = await runScout({ agent: scoutWith(model, search), profile: sampleProfile(), requestId: "r1", today: "2026-12-07" });

    assert.match(result.report, /SQL is standard \[1\]/);
    assert.match(result.report, /## Sources\n1\. Data Analyst roles in Toronto — https:\/\/jobs\.example\.org\/toronto-analyst/);
    assert.doesNotMatch(result.report, /S:[0-9a-f]{6}|"results"/);
    assert.equal(result.evidence.ok, 1);
  });

  it("sends the candidate card, including the bonus timeline, to the model", async () => {
    const search = fakeTavily(() => ({ results: [posting("a"), posting("b"), posting("c")] }));
    const model = searchThenAnswer(() => "report");

    await runScout({ agent: scoutWith(model, search), profile: sampleProfile({ weeksAvailable: 3 }), requestId: "r2" });

    const firstPrompt = model.calls[0].messages.map((message) => message.text).join("\n");
    assert.match(firstPrompt, /Skill Gap Scout/);
    assert.match(firstPrompt, /timeline blocks: Week 1 \| Week 2 \| Week 3/);
    assert.match(firstPrompt, /compressed/);
  });

  it("rejects an answer written without any search as NO_RESEARCH (502)", async () => {
    const search = fakeTavily(() => ({ results: [posting("a")] }));
    const model = fakeModel().respond(new AIMessage("From memory: everyone wants Python."));

    await assert.rejects(runScout({ agent: scoutWith(model, search), profile: sampleProfile(), requestId: "r3" }), {
      code: "NO_RESEARCH",
      status: 502,
    });
    assert.equal(search.queries.length, 0);
  });

  it("refuses to produce a report when every search failed (503)", async () => {
    const search = fakeTavily(() => {
      throw new Error("Tavily is down");
    });
    const model = searchThenAnswer(() => "Here are the requirements anyway.");

    await assert.rejects(runScout({ agent: scoutWith(model, search), profile: sampleProfile(), requestId: "r4" }), {
      code: "SEARCH_UNAVAILABLE",
      status: 503,
    });
  });

  it("still answers, with an evidence note, when searches ran but found nothing", async () => {
    const search = fakeTavily(() => ({ results: [] }));
    const model = searchThenAnswer(() => "## Market snapshot\nNo evidence was found.");

    const result = await runScout({ agent: scoutWith(model, search), profile: sampleProfile(), requestId: "r5" });
    assert.match(result.report, /none of the searches returned usable results/);
  });

  it("maps a model error to AGENT_FAILED (502) and keeps the cause", async () => {
    const search = fakeTavily(() => ({ results: [] }));
    const model = fakeModel().alwaysThrow(new Error("429 quota"));

    await assert.rejects(runScout({ agent: scoutWith(model, search), profile: sampleProfile(), requestId: "r6" }), (error) => {
      assert.equal(error.code, "AGENT_FAILED");
      assert.equal(error.status, 502);
      assert.match(error.cause.message, /429/);
      return true;
    });
  });

  it("maps a run that exceeds the time limit to AGENT_TIMEOUT (504)", async () => {
    const slowAgent = {
      invoke: (input, { signal }) =>
        new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    };
    await assert.rejects(runScout({ agent: slowAgent, profile: sampleProfile(), requestId: "r7", timeoutMs: 20 }), {
      code: "AGENT_TIMEOUT",
      status: 504,
    });
  });

  it("reports EMPTY_ANSWER (502) when the final model text is blank", async () => {
    const search = fakeTavily(() => ({ results: [posting("a")] }));
    const model = searchThenAnswer(() => "   ");
    await assert.rejects(runScout({ agent: scoutWith(model, search), profile: sampleProfile(), requestId: "r8" }), {
      code: "EMPTY_ANSWER",
    });
  });
});

describe("finalAnswer", () => {
  it("reads text parts of the last AI message and skips reasoning and thought blocks", () => {
    const last = new AIMessage({
      content: [
        { type: "reasoning", reasoning: "hidden plan" },
        { type: "text", text: "Gemini thought summary", thought: true },
        { type: "text", text: "Part one. " },
        { type: "text", text: "Part two." },
      ],
    });
    assert.equal(finalAnswer([last]), "Part one. Part two.");
  });

  it("returns nothing when the run ended on a tool request or a non-AI message", () => {
    const pending = new AIMessage({ content: "", tool_calls: [{ name: SEARCH_TOOL, args: { query: "x" }, id: "1" }] });
    assert.equal(finalAnswer([pending]), "");
    assert.equal(finalAnswer([]), "");
  });
});

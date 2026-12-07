import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AIMessage, ToolMessage } from "langchain";
import { collectEvidence, finalizeReport } from "../app/citations.js";
import { SEARCH_TOOL, readTavilyPayload, sourceKey } from "../app/searchLedger.js";
import { posting } from "./support.js";

const searchMessage = (entry, id = "call") =>
  new ToolMessage({ content: "for the model", tool_call_id: id, name: SEARCH_TOOL, artifact: entry });

const okEntry = (...slugs) => readTavilyPayload(JSON.stringify({ results: slugs.map((slug) => posting(slug)) }));

const keyOf = (slug) => sourceKey(posting(slug).url);

describe("collectEvidence", () => {
  it("tallies outcomes and de-duplicates sources across searches", () => {
    const evidence = collectEvidence([
      new AIMessage("thinking"),
      searchMessage(okEntry("a", "b"), "1"),
      searchMessage(okEntry("b", "c"), "2"),
      searchMessage({ outcome: "failed", reason: "boom", sources: [] }, "3"),
      searchMessage({ outcome: "skipped", sources: [] }, "4"),
    ]);
    assert.equal(evidence.attempted, 3);
    assert.equal(evidence.ok, 2);
    assert.equal(evidence.failed, 1);
    assert.equal(evidence.skipped, 1);
    assert.deepEqual([...evidence.sources.keys()], [keyOf("a"), keyOf("b"), keyOf("c")]);
  });

  it("ignores tool messages from other tools or without an artifact", () => {
    const other = new ToolMessage({ content: "x", tool_call_id: "9", name: "calculator", artifact: { outcome: "ok" } });
    const bare = new ToolMessage({ content: "x", tool_call_id: "8", name: SEARCH_TOOL });
    assert.equal(collectEvidence([other, bare]).attempted, 0);
  });
});

describe("finalizeReport", () => {
  const evidence = collectEvidence([searchMessage(okEntry("a", "b", "c"))]);

  it("turns citation keys into numbers in order of first use and lists only cited sources", () => {
    const draft = `SQL shows up everywhere [${keyOf("c")}]. Python too [${keyOf("a")}, ${keyOf("c")}].`;
    const report = finalizeReport(draft, evidence);
    assert.match(report.text, /everywhere \[1\]\. Python too \[2, 1\]\./);
    assert.match(report.text, /## Sources\n1\. Posting c — https:\/\/jobs\.example\.org\/c \(published 2026-11-20\)\n2\. Posting a/);
    assert.doesNotMatch(report.text, /jobs\.example\.org\/b/);
    assert.equal(report.citedCount, 2);
  });

  it("resolves grouped keys that drop the S: prefix after the first, as Gemini wrote them live", () => {
    const hex = (slug) => keyOf(slug).slice(2);
    const draft = `Stacks use Node.js [S:${hex("b")}, ${hex("a")}; ${hex("b")}] and Redis (S:${hex("c")}).`;
    const report = finalizeReport(draft, evidence);
    assert.match(report.text, /Node\.js \[1, 2\] and Redis \[3\]\./);
    assert.equal(report.citedCount, 3);
    assert.doesNotMatch(report.text, /No inline citations/);
  });

  it("resolves bare keys written outside brackets", () => {
    const report = finalizeReport(`Testing matters, see ${keyOf("a")}.`, evidence);
    assert.match(report.text, /see \[1\]\./);
  });

  it("drops invented keys and links that search never returned", () => {
    const draft = `Claim [S:ffffff]. See [this board](https://made-up.example.com/jobs) and https://fake.example.net/x. Real: ${posting("a").url}.`;
    const report = finalizeReport(draft, evidence);
    assert.doesNotMatch(report.text, /S:ffffff|made-up\.example|fake\.example/);
    assert.match(report.text, /See this board and \(link removed: not returned by search\)\./);
    assert.match(report.text, /Real: https:\/\/jobs\.example\.org\/a\./);
    assert.match(report.text, /Citation check:\*\* removed 2 link\(s\) and 1 citation key\(s\)/);
  });

  it("falls back to every retrieved source when the model cited nothing", () => {
    const report = finalizeReport("No keys here.", evidence);
    assert.match(report.text, /No inline citations were made/);
    assert.match(report.text, /3\. Posting c/);
  });

  it("warns when the evidence base is thin or partly failed", () => {
    const thin = collectEvidence([
      searchMessage(okEntry("a"), "1"),
      searchMessage({ outcome: "failed", reason: "x", sources: [] }, "2"),
    ]);
    const text = finalizeReport("Body.", thin).text;
    assert.match(text, /only 1 source\(s\) were retrieved/);
    assert.match(text, /1 of 2 searches failed/);
  });

  it("states that nothing is evidence-backed when every search came back empty", () => {
    const empty = collectEvidence([searchMessage({ outcome: "empty", sources: [] })]);
    const text = finalizeReport("Body.", empty).text;
    assert.match(text, /^> \*\*Evidence note:\*\* none of the searches returned usable results/);
    assert.match(text, /No sources were retrieved during this request\./);
  });
});

describe("readTavilyPayload", () => {
  it("keeps only http(s) results and trims long excerpts", () => {
    const entry = readTavilyPayload(
      JSON.stringify({ results: [{ ...posting("a"), content: "x".repeat(2000) }, { title: "bad", url: "ftp://nope" }] }),
    );
    assert.equal(entry.outcome, "ok");
    assert.equal(entry.sources.length, 1);
    assert.equal(entry.sources[0].excerpt.length, 450);
    assert.equal(entry.sources[0].site, "jobs.example.org");
  });

  it("separates 'no results' from real failures and redacts key-like strings", () => {
    assert.equal(readTavilyPayload(JSON.stringify({ error: "No search results found for 'x'" })).outcome, "empty");
    const failed = readTavilyPayload(JSON.stringify({ error: "401 Unauthorized for tvly-abc123SECRET" }));
    assert.equal(failed.outcome, "failed");
    assert.doesNotMatch(failed.reason, /abc123SECRET/);
    assert.equal(readTavilyPayload("not json").outcome, "failed");
  });
});

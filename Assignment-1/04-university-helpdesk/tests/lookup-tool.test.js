import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LOOKUP_TOOL_NAME, makeLookupTool } from "../src/agent/lookup-tool.js";

const toolWithLog = () => {
  const lines = [];
  return { lookup: makeLookupTool({ report: (line) => lines.push(line) }), lines };
};

describe("get_university_information tool", () => {
  it("exposes the contracted name, a topic list in its description and a string topic schema", () => {
    const { lookup } = toolWithLog();
    assert.equal(lookup.name, "get_university_information");
    assert.equal(LOOKUP_TOOL_NAME, lookup.name);
    for (const topic of ["attendance", "examination", "fees", "library", "assignments", "scholarship"]) {
      assert.match(lookup.description, new RegExp(topic));
    }
    assert.match(lookup.description, /two calls/);
    assert.equal(lookup.schema.safeParse({ topic: "fees" }).success, true);
  });

  it("returns the stored record and logs the execution", async () => {
    const { lookup, lines } = toolWithLog();
    const output = await lookup.invoke({ topic: "Fee payment" });
    assert.equal(output, "RECORD [fees]: The semester fee payment deadline is December 5.");
    assert.deepEqual(lines, ['[tool] get_university_information topic="Fee payment" | matched: fees']);
  });

  it("tags the log line with the request id passed through the run config", async () => {
    const { lookup, lines } = toolWithLog();
    await lookup.invoke({ topic: "library" }, { configurable: { requestId: 7 } });
    assert.equal(lines[0], '[tool] req#7 get_university_information topic="library" | matched: library');
  });

  it("returns a NO RECORD notice for an unknown topic instead of inventing one", async () => {
    const { lookup, lines } = toolWithLog();
    const output = await lookup.invoke({ topic: "hostel Wi-Fi password" });
    assert.match(output, /^NO RECORD: .*"hostel Wi-Fi password"/);
    assert.match(output, /do not guess/);
    assert.match(lines[0], /matched: nothing \(no record\)$/);
  });

  it("rejects arguments that break the Zod schema before the lookup runs", async () => {
    const { lookup, lines } = toolWithLog();
    for (const args of [{ topic: 42 }, {}, { topic: "   " }, { topic: "x".repeat(121) }]) {
      await assert.rejects(() => lookup.invoke(args), JSON.stringify(args));
    }
    assert.deepEqual(lines, []);
  });
});

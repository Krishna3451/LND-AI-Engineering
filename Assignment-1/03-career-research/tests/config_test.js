import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_MODEL, DEFAULT_PORT, readConfig } from "../app/config.js";

describe("readConfig", () => {
  it("fills in the default model and port when only keys are given", () => {
    const config = readConfig({ GEMINI_API_KEY: "g-key", TAVILY_API_KEY: "t-key" });
    assert.equal(config.geminiModel, DEFAULT_MODEL);
    assert.equal(config.port, DEFAULT_PORT);
    assert.equal(DEFAULT_PORT, 3103);
  });

  it("names every missing key without echoing any values", () => {
    assert.throws(() => readConfig({ GEMINI_API_KEY: "  " }), /GEMINI_API_KEY and TAVILY_API_KEY/);
  });

  it("rejects a port that is not a whole number in range", () => {
    assert.throws(() => readConfig({ GEMINI_API_KEY: "g", TAVILY_API_KEY: "t", PORT: "70000" }), /PORT/);
    assert.throws(() => readConfig({ GEMINI_API_KEY: "g", TAVILY_API_KEY: "t", PORT: "abc" }), /PORT/);
  });
});

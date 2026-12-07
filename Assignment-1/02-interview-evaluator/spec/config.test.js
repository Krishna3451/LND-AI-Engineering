import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readConfig } from "../src/config.js";

describe("readConfig", () => {
  it("fails fast without an API key", () => {
    assert.throws(() => readConfig({ GEMINI_API_KEY: "  " }), /GEMINI_API_KEY is not set/);
  });

  it("falls back to the default model and port 3102", () => {
    assert.deepEqual(readConfig({ GEMINI_API_KEY: "test-key" }), {
      apiKey: "test-key",
      model: "gemini-2.5-flash",
      port: 3102,
    });
  });

  it("honours GEMINI_MODEL and PORT overrides", () => {
    const config = readConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-2.5-pro", PORT: "4000" });
    assert.equal(config.model, "gemini-2.5-pro");
    assert.equal(config.port, 4000);
  });

  it("rejects a non-numeric PORT", () => {
    assert.throws(() => readConfig({ GEMINI_API_KEY: "k", PORT: "abc" }), /PORT must be an integer/);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MODEL, DEFAULT_PORT, loadSettings } from "../src/settings.js";

describe("loadSettings", () => {
  it("falls back to the default model and port", () => {
    assert.deepEqual(loadSettings({ GEMINI_API_KEY: "placeholder" }), {
      apiKey: "placeholder",
      model: DEFAULT_MODEL,
      port: DEFAULT_PORT,
    });
  });

  it("honours explicit model and port values", () => {
    const settings = loadSettings({ GEMINI_API_KEY: "placeholder", GEMINI_MODEL: "gemini-x", PORT: "4000" });
    assert.equal(settings.model, "gemini-x");
    assert.equal(settings.port, 4000);
  });

  it("collects every configuration problem into one error", () => {
    assert.throws(() => loadSettings({ PORT: "eighty" }), /GEMINI_API_KEY is not set.*PORT must be an integer/);
  });
});

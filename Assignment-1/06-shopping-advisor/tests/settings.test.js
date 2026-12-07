import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readSettings } from "../lib/settings.js";

const complete = { GEMINI_API_KEY: "g-key", GEMINI_MODEL: "some-gemini-model", TAVILY_API_KEY: "t-key" };

describe("readSettings", () => {
  it("defaults the port to 3106", () => {
    assert.equal(readSettings(complete).port, 3106);
  });

  it("uses PORT when it is a valid integer", () => {
    assert.equal(readSettings({ ...complete, PORT: "4010" }).port, 4010);
  });

  it("lists every missing or blank variable by name", () => {
    assert.throws(() => readSettings({ GEMINI_MODEL: "  " }), /GEMINI_API_KEY, GEMINI_MODEL, TAVILY_API_KEY/);
  });

  it("rejects a non-numeric or out-of-range PORT", () => {
    assert.throws(() => readSettings({ ...complete, PORT: "web" }), /PORT must be an integer/);
    assert.throws(() => readSettings({ ...complete, PORT: "70000" }), /PORT must be an integer/);
  });
});

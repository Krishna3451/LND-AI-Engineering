import { test } from "node:test";
import assert from "node:assert/strict";
import { readSettings } from "../src/lib/settings.js";

const env = { GEMINI_API_KEY: " k-123 ", GEMINI_MODEL: " gemini-x ", PORT: "4500" };

test("reads and trims the Gemini settings", () => {
  assert.deepEqual(readSettings(env), { apiKey: "k-123", modelName: "gemini-x", port: 4500 });
});

test("falls back to port 3101", () => {
  assert.equal(readSettings({ ...env, PORT: undefined }).port, 3101);
  assert.equal(readSettings({ ...env, PORT: "  " }).port, 3101);
});

test("names every missing variable", () => {
  assert.throws(() => readSettings({}), /GEMINI_API_KEY and GEMINI_MODEL/);
  assert.throws(() => readSettings({ ...env, GEMINI_MODEL: "   " }), /set GEMINI_MODEL in/);
});

for (const PORT of ["abc", "0", "70000", "80.5"]) {
  test(`rejects PORT=${PORT}`, () => {
    assert.throws(() => readSettings({ ...env, PORT }), /PORT must be a whole number/);
  });
}

test("never echoes the API key in an error", () => {
  assert.throws(
    () => readSettings({ GEMINI_API_KEY: "top-secret-value", PORT: "x" }),
    (err) => !err.message.includes("top-secret-value"),
  );
});

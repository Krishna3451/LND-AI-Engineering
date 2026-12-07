import { test } from "node:test";
import assert from "node:assert/strict";
import { createReplyDrafter, GENERATION_SETTINGS } from "../src/services/replyDrafter.js";
import { SYSTEM_INSTRUCTION } from "../src/services/promptComposer.js";
import { stubGenai } from "./doubles.js";

const ticket = { customerName: "Isha", complaint: "Where is my refund?", tone: "friendly" };

test("sends the configured model, prompt and generation settings", async () => {
  const genai = stubGenai(() => ({ text: "Hi Isha, ..." }));
  await createReplyDrafter({ genai, modelName: "gemini-test" })(ticket);

  const [request] = genai.requests;
  assert.equal(request.model, "gemini-test");
  assert.match(request.contents, /"customerName": "Isha"/);
  assert.equal(request.config.systemInstruction, SYSTEM_INSTRUCTION);
  assert.equal(request.config.temperature, GENERATION_SETTINGS.temperature);
  assert.equal(request.config.topP, GENERATION_SETTINGS.topP);
  assert.ok(request.config.abortSignal instanceof AbortSignal);
});

test("returns the trimmed reply text only", async () => {
  const genai = stubGenai(() => ({ text: "\n  Hi Isha, your refund timeline...  \n", candidates: [{}] }));
  assert.equal(await createReplyDrafter({ genai, modelName: "m" })(ticket), "Hi Isha, your refund timeline...");
});

test("reuses one client across many drafts", async () => {
  const genai = stubGenai(() => ({ text: "ok" }));
  const draft = createReplyDrafter({ genai, modelName: "m" });
  await Promise.all([draft(ticket), draft(ticket), draft(ticket)]);
  assert.equal(genai.requests.length, 3);
});

test("wraps a thrown SDK error as request_failed and keeps the cause", async () => {
  const boom = new Error("403 PERMISSION_DENIED");
  const genai = stubGenai(() => {
    throw boom;
  });
  await assert.rejects(createReplyDrafter({ genai, modelName: "m" })(ticket), (err) => {
    assert.equal(err.kind, "request_failed");
    assert.equal(err.cause, boom);
    return true;
  });
});

test("reports a timeout when the abort signal fires", async () => {
  const genai = stubGenai(
    ({ config }) =>
      new Promise((resolve, reject) => {
        config.abortSignal.addEventListener("abort", () => reject(config.abortSignal.reason));
      }),
  );
  await assert.rejects(createReplyDrafter({ genai, modelName: "m", timeoutMs: 20 })(ticket), { kind: "timeout" });
});

for (const [label, payload] of [
  ["empty text", { text: "" }],
  ["whitespace text", { text: "  \n " }],
  ["missing text", { candidates: [{ finishReason: "SAFETY" }] }],
  ["non-string text", { text: 12 }],
  ["undefined result", undefined],
]) {
  test(`rejects ${label} as empty_output`, async () => {
    const genai = stubGenai(() => payload);
    await assert.rejects(createReplyDrafter({ genai, modelName: "m" })(ticket), { kind: "empty_output" });
  });
}

test("records the finish reason for an empty completion", async () => {
  const genai = stubGenai(() => ({ candidates: [{ finishReason: "SAFETY" }] }));
  await assert.rejects(createReplyDrafter({ genai, modelName: "m" })(ticket), { finishReason: "SAFETY" });
});

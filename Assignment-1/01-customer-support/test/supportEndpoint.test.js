import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestServer } from "./doubles.js";

let replyText;
let failWith;
let harness;

before(async () => {
  harness = await startTestServer({
    timeoutMs: 50,
    respond: () => {
      if (failWith) return failWith();
      return { text: replyText };
    },
  });
});

after(() => harness.stop());

beforeEach(() => {
  replyText = "Hello Dev, damaged items are replaced once verified.";
  failWith = undefined;
  harness.genai.requests.length = 0;
  harness.logged.length = 0;
});

const goodTicket = { customerName: "Dev", complaint: "My lamp arrived with a shattered shade.", tone: "professional" };

test("200: returns exactly { response } with the generated text", async () => {
  const { status, json } = await harness.send("/support/reply", { body: goodTicket });
  assert.equal(status, 200);
  assert.deepEqual(json, { response: replyText });
  assert.equal(harness.genai.requests.length, 1);
});

test("200: every tone is accepted", async () => {
  for (const tone of ["professional", "friendly", "apologetic", "FRIENDLY"]) {
    const { status } = await harness.send("/support/reply", { body: { ...goodTicket, tone } });
    assert.equal(status, 200, tone);
  }
});

const invalidRequests = [
  ["blank complaint", { body: { ...goodTicket, complaint: "    " } }, ["complaint"]],
  ["missing complaint", { body: { customerName: "Dev", tone: "friendly" } }, ["complaint"]],
  ["unsupported tone", { body: { ...goodTicket, tone: "sarcastic" } }, ["tone"]],
  ["numeric name", { body: { ...goodTicket, customerName: 404 } }, ["customerName"]],
  ["empty object", { body: {} }, ["customerName", "complaint", "tone"]],
  ["array body", { body: [goodTicket] }, ["body"]],
  ["plain-text body", { rawBody: "Dev wants help", headers: { "content-type": "text/plain" } }, ["body"]],
  ["no body at all", {}, ["customerName", "complaint", "tone"]],
];

for (const [label, request, fields] of invalidRequests) {
  test(`400: ${label} never reaches the model`, async () => {
    const { status, json } = await harness.send("/support/reply", request);
    assert.equal(status, 400);
    assert.equal(json.error.code, "INVALID_TICKET");
    assert.deepEqual(json.error.details.map((d) => d.field), fields);
    assert.equal(harness.genai.requests.length, 0);
  });
}

for (const rawBody of ['{"customerName": "Dev",', "null"]) {
  test(`400: unparseable JSON ${rawBody} gets its own code`, async () => {
    const { status, json } = await harness.send("/support/reply", { rawBody });
    assert.equal(status, 400);
    assert.equal(json.error.code, "MALFORMED_JSON");
    assert.equal(harness.genai.requests.length, 0);
  });
}

test("413: oversized bodies are refused before validation", async () => {
  const { status, json } = await harness.send("/support/reply", { body: { ...goodTicket, complaint: "z".repeat(10_000) } });
  assert.equal(status, 413);
  assert.equal(json.error.code, "PAYLOAD_TOO_LARGE");
  assert.equal(harness.genai.requests.length, 0);
});

const upstreamCases = [
  ["the SDK throws", () => { throw new Error("fetch failed: ECONNRESET secret-detail"); }, "MODEL_UNAVAILABLE"],
  ["the SDK rejects", () => Promise.reject(new Error("429 RESOURCE_EXHAUSTED")), "MODEL_UNAVAILABLE"],
  ["the model returns blank text", () => ({ text: "   " }), "MODEL_EMPTY_REPLY"],
  ["the model is blocked", () => ({ candidates: [{ finishReason: "SAFETY" }] }), "MODEL_EMPTY_REPLY"],
  ["the model never answers", () => new Promise(() => {}), "MODEL_TIMEOUT"],
];

for (const [label, failure, code] of upstreamCases) {
  test(`502: ${label}`, async () => {
    failWith = failure;
    const { status, json } = await harness.send("/support/reply", { body: goodTicket });
    assert.equal(status, 502);
    assert.equal(json.error.code, code);
    assert.ok(!JSON.stringify(json).includes("secret-detail"));
    assert.equal(harness.logged.length, 1);
  });
}

test("500: an unexpected drafter bug is not reported as a model failure", async () => {
  const { buildServer } = await import("../src/app.js");
  const logged = [];
  const app = buildServer({
    draftReply: async () => {
      throw new TypeError("undefined is not a function");
    },
    log: (...parts) => logged.push(parts),
  });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/support/reply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(goodTicket),
    });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error.code, "INTERNAL_ERROR");
    assert.equal(logged.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("GET /health reports ok without calling the model", async () => {
  const { status, json } = await harness.send("/health", { method: "GET" });
  assert.equal(status, 200);
  assert.deepEqual(json, { status: "ok" });
  assert.equal(harness.genai.requests.length, 0);
});

test("404: unknown routes and wrong methods return JSON", async () => {
  const wrongPath = await harness.send("/support/replies", { body: goodTicket });
  const wrongMethod = await harness.send("/support/reply", { method: "GET" });
  for (const { status, json } of [wrongPath, wrongMethod]) {
    assert.equal(status, 404);
    assert.equal(json.error.code, "ROUTE_NOT_FOUND");
  }
});

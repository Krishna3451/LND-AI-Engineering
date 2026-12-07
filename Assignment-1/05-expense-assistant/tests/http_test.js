import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PROMPT_MAX_CHARS } from "../src/http/chat-request.js";
import { makeServer } from "../src/http/server.js";

let respond;
let received;
let errors;
let server;
let url;

const post = (body, { raw = false, contentType = "application/json" } = {}) =>
  fetch(`${url}/expenses/chat`, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body: raw ? body : JSON.stringify(body),
  });

before(async () => {
  const ask = async (input) => {
    received.push(input);
    return respond(input);
  };
  server = makeServer({ ask, logError: (line) => errors.push(line) }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  received = [];
  errors = [];
  respond = () => "You have spent INR 13,500 so far.";
});

describe("POST /expenses/chat success path", () => {
  it("returns only the response text", async () => {
    const res = await post({ prompt: "Total spend so far?" });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: "You have spent INR 13,500 so far." });
  });

  it("trims the prompt and defaults authorizeAddExpense to false", async () => {
    await post({ prompt: "  Total spend so far?  " });
    assert.deepEqual(received, [{ prompt: "Total spend so far?", authorizeAddExpense: false }]);
  });

  it("forwards an explicit authorization", async () => {
    await post({ prompt: "Add INR 250 for food", authorizeAddExpense: true });
    assert.equal(received[0].authorizeAddExpense, true);
  });
});

describe("POST /expenses/chat validation (400)", () => {
  for (const [label, body, field] of [
    ["a missing prompt", {}, "prompt"],
    ["a whitespace-only prompt", { prompt: "   " }, "prompt"],
    ["a numeric prompt", { prompt: 42 }, "prompt"],
    ["an oversized prompt", { prompt: "x".repeat(PROMPT_MAX_CHARS + 1) }, "prompt"],
    ["a string authorization flag", { prompt: "Add 100 food", authorizeAddExpense: "yes" }, "authorizeAddExpense"],
    ["a JSON array body", [{ prompt: "hi" }], "body"],
  ]) {
    it(`rejects ${label}`, async () => {
      const res = await post(body);
      assert.equal(res.status, 400);
      const { error } = await res.json();
      assert.equal(error.code, "INVALID_REQUEST");
      assert.ok(error.details.some((detail) => detail.field === field), JSON.stringify(error.details));
      assert.equal(received.length, 0);
    });
  }

  it("rejects malformed JSON", async () => {
    const res = await post('{"prompt": ', { raw: true });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "MALFORMED_JSON");
  });

  it("rejects a body that is not JSON at all", async () => {
    const res = await post("prompt=hello", { raw: true, contentType: "text/plain" });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.details[0].field, "body");
  });
});

describe("POST /expenses/chat failures", () => {
  it("maps an agent exception to 502 without leaking the message", async () => {
    respond = () => {
      throw new Error("secret upstream detail");
    };
    const res = await post({ prompt: "How much have I spent?" });
    assert.equal(res.status, 502);
    const payload = await res.json();
    assert.equal(payload.error.code, "MODEL_FAILURE");
    assert.doesNotMatch(JSON.stringify(payload), /secret upstream detail/);
    assert.equal(errors.length, 1);
  });

  it("maps a rate-limit error to 503", async () => {
    respond = () => {
      throw Object.assign(new Error("Too Many Requests"), { status: 429 });
    };
    const res = await post({ prompt: "How much have I spent?" });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, "MODEL_BUSY");
  });

  it("maps a @langchain/google quota error (statusCode 429, no 429 in the text) to 503", async () => {
    respond = () => {
      throw Object.assign(new Error("You exceeded your current quota"), { statusCode: 429 });
    };
    const res = await post({ prompt: "How much have I spent?" });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, "MODEL_BUSY");
  });

  it("maps an empty agent answer to 502", async () => {
    respond = () => null;
    const res = await post({ prompt: "How much have I spent?" });
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error.code, "EMPTY_REPLY");
  });

  it("answers unknown routes with 404", async () => {
    const res = await fetch(`${url}/expenses`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, "NOT_FOUND");
  });
});

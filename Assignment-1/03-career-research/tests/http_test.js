import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { buildHttpApp } from "../app/http.js";
import { scoutFailure } from "../app/scout.js";
import { recordingLog, sampleProfile } from "./support.js";

const evidence = { ok: 2, empty: 0, failed: 0, sources: new Map([["S:aaaaaa", {}]]) };

describe("POST /career/analyze", () => {
  let server;
  let baseUrl;
  let nextOutcome;
  const received = [];
  const log = recordingLog();

  before(async () => {
    const analyze = async (profile, requestId) => {
      received.push({ profile, requestId });
      return nextOutcome();
    };
    const app = buildHttpApp({ analyze, log, newRequestId: () => "fixedid1" });
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => server.close());

  const post = (body, { raw, path = "/career/analyze", type = "application/json" } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": type },
      body: raw ?? JSON.stringify(body),
    });

  it("returns 200 with just the response string", async () => {
    nextOutcome = async () => ({ report: "## Market snapshot\n...", evidence, citedCount: 1 });
    const res = await post(sampleProfile({ weeksAvailable: 6 }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: "## Market snapshot\n..." });
    assert.equal(received.at(-1).profile.weeksAvailable, 6);
    assert.equal(received.at(-1).requestId, "fixedid1");
    assert.ok(log.lines.some((line) => /req=fixedid1 200 in .* sources=1 cited=1/.test(line)));
  });

  it("returns 400 with field-level issues when targetRole is missing, without calling the agent", async () => {
    const calls = received.length;
    const { targetRole, ...rest } = sampleProfile();
    const res = await post(rest);
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error.code, "INVALID_PROFILE");
    assert.deepEqual(body.error.issues, [{ field: "targetRole", message: "is required" }]);
    assert.equal(received.length, calls);
  });

  it("returns 400 when currentSkills is not an array of strings", async () => {
    const res = await post(sampleProfile({ currentSkills: "SQL, Excel" }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.issues[0].field, "currentSkills");
  });

  it("returns 400 for weeksAvailable outside 1-52", async () => {
    const res = await post(sampleProfile({ weeksAvailable: 60 }));
    assert.equal(res.status, 400);
    assert.match((await res.json()).error.message, /weeksAvailable must be at most 52/);
  });

  it("returns 400 MALFORMED_JSON for broken JSON and 400 for a non-JSON body", async () => {
    const broken = await post(null, { raw: '{"targetRole": ' });
    assert.equal(broken.status, 400);
    assert.equal((await broken.json()).error.code, "MALFORMED_JSON");

    const text = await post(null, { raw: "targetRole=Dev", type: "text/plain" });
    assert.equal(text.status, 400);
    assert.equal((await text.json()).error.issues[0].field, "body");
  });

  for (const [code, status] of [
    ["SEARCH_UNAVAILABLE", 503],
    ["AGENT_FAILED", 502],
    ["AGENT_TIMEOUT", 504],
  ]) {
    it(`passes a ${code} failure through as HTTP ${status}`, async () => {
      nextOutcome = async () => {
        throw scoutFailure(code, status, `${code} happened`, new Error("hidden detail"));
      };
      const res = await post(sampleProfile());
      const body = await res.json();
      assert.equal(res.status, status);
      assert.deepEqual(body, { error: { code, message: `${code} happened` } });
      assert.doesNotMatch(JSON.stringify(body), /hidden detail/);
      assert.ok(log.lines.some((line) => line.includes(`${status} ${code}: ${code} happened | cause: hidden detail`)));
    });
  }

  it("hides unexpected errors behind a generic 500", async () => {
    nextOutcome = async () => {
      throw new TypeError("cannot read secretThing");
    };
    const res = await post(sampleProfile());
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error.code, "INTERNAL_ERROR");
  });

  it("answers unknown routes with a JSON 404", async () => {
    const res = await post({}, { path: "/career/unknown" });
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, "NOT_FOUND");
  });
});

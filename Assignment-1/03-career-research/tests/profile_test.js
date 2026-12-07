import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseProfile } from "../app/profile.js";
import { sampleProfile } from "./support.js";

const fieldsOf = (result) => result.issues.map((issue) => issue.field);

describe("parseProfile", () => {
  it("trims text, de-duplicates skills case-insensitively and keeps weeksAvailable", () => {
    const result = parseProfile(
      sampleProfile({ targetRole: "  Data Analyst ", currentSkills: [" SQL", "sql", "Excel "], weeksAvailable: 10 }),
    );
    assert.equal(result.ok, true);
    assert.equal(result.profile.targetRole, "Data Analyst");
    assert.deepEqual(result.profile.currentSkills, ["SQL", "Excel"]);
    assert.equal(result.profile.weeksAvailable, 10);
  });

  it("accepts an empty skills list and defaults to a four-week plan", () => {
    const { weeksAvailable, ...withoutWeeks } = sampleProfile({ currentSkills: [] });
    const result = parseProfile(withoutWeeks);
    assert.equal(result.ok, true);
    assert.deepEqual(result.profile.currentSkills, []);
    assert.equal(result.profile.weeksAvailable, 4);
  });

  it("reports a missing targetRole as required", () => {
    const { targetRole, ...rest } = sampleProfile();
    const result = parseProfile(rest);
    assert.equal(result.ok, false);
    assert.deepEqual(result.issues, [{ field: "targetRole", message: "is required" }]);
  });

  it("collects every problem in one pass instead of stopping at the first", () => {
    const result = parseProfile({ targetRole: "   ", currentSkills: "React", experienceLevel: 3 });
    assert.equal(result.ok, false);
    assert.deepEqual(fieldsOf(result).sort(), ["currentSkills", "experienceLevel", "location", "targetRole"]);
  });

  it("points at the exact skill that is not a string", () => {
    const result = parseProfile(sampleProfile({ currentSkills: ["SQL", 42, ""] }));
    assert.deepEqual(fieldsOf(result), ["currentSkills.1", "currentSkills.2"]);
  });

  it("explains that currentSkills may be an empty array when it is missing", () => {
    const { currentSkills, ...rest } = sampleProfile();
    const result = parseProfile(rest);
    assert.match(result.issues[0].message, /send \[\]/);
  });

  for (const weeks of [0, 53, 2.5, "6", null]) {
    it(`rejects weeksAvailable=${JSON.stringify(weeks)}`, () => {
      const result = parseProfile(sampleProfile({ weeksAvailable: weeks }));
      assert.equal(result.ok, false);
      assert.deepEqual(fieldsOf(result), ["weeksAvailable"]);
    });
  }

  it("accepts the 1 and 52 week boundaries", () => {
    assert.equal(parseProfile(sampleProfile({ weeksAvailable: 1 })).ok, true);
    assert.equal(parseProfile(sampleProfile({ weeksAvailable: 52 })).ok, true);
  });

  it("rejects bodies that are not objects", () => {
    for (const body of [undefined, null, [], "text"]) {
      const result = parseProfile(body);
      assert.equal(result.ok, false);
      assert.equal(result.issues[0].field, "body");
    }
  });
});

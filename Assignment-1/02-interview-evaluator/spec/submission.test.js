import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseSubmission } from "../src/evaluation/submission.js";

const base = {
  topic: "Databases",
  difficulty: "intermediate",
  question: "Why would you add an index to a column?",
  candidateAnswer: "To speed up lookups that filter on that column.",
};

const fieldsWithProblems = (result) => result.problems.map((p) => p.field);

describe("parseSubmission", () => {
  it("accepts a complete submission and trims every field", () => {
    const result = parseSubmission({ ...base, topic: "  Databases  ", candidateAnswer: "\n" + base.candidateAnswer + "  " });
    assert.equal(result.ok, true);
    assert.deepEqual(result.submission, base);
  });

  it("reports every missing field at once instead of stopping at the first", () => {
    const result = parseSubmission({});
    assert.equal(result.ok, false);
    assert.deepEqual(fieldsWithProblems(result), ["topic", "difficulty", "question", "candidateAnswer"]);
  });

  for (const blank of ["", "   ", "\t\n"]) {
    it(`rejects a candidateAnswer of ${JSON.stringify(blank)}`, () => {
      const result = parseSubmission({ ...base, candidateAnswer: blank });
      assert.deepEqual(result.problems, [{ field: "candidateAnswer", problem: "must not be empty or whitespace" }]);
    });
  }

  it("rejects non-string values with a type message", () => {
    const result = parseSubmission({ ...base, question: 42, difficulty: ["hard"] });
    assert.deepEqual(result.problems, [
      { field: "difficulty", problem: "must be a string" },
      { field: "question", problem: "must be a string" },
    ]);
  });

  it("rejects an over-long candidateAnswer", () => {
    const result = parseSubmission({ ...base, candidateAnswer: "x".repeat(6001) });
    assert.equal(result.problems[0].field, "candidateAnswer");
    assert.match(result.problems[0].problem, /6000 characters/);
  });

  it("accepts free-form difficulty labels such as 'senior'", () => {
    assert.equal(parseSubmission({ ...base, difficulty: "senior" }).ok, true);
  });

  it("keeps a provided referenceAnswer, trimmed", () => {
    const result = parseSubmission({ ...base, referenceAnswer: "  Indexes trade write cost for read speed. " });
    assert.equal(result.submission.referenceAnswer, "Indexes trade write cost for read speed.");
  });

  it("treats a null referenceAnswer as not provided", () => {
    const result = parseSubmission({ ...base, referenceAnswer: null });
    assert.equal(result.ok, true);
    assert.equal("referenceAnswer" in result.submission, false);
  });

  it("rejects a referenceAnswer that is present but blank or not text", () => {
    assert.equal(parseSubmission({ ...base, referenceAnswer: "  " }).problems[0].field, "referenceAnswer");
    assert.equal(parseSubmission({ ...base, referenceAnswer: { text: "x" } }).problems[0].problem, "must be a string");
  });

  for (const body of [null, "text", 7, [base]]) {
    it(`rejects a non-object body: ${JSON.stringify(body)?.slice(0, 20)}`, () => {
      assert.deepEqual(parseSubmission(body).problems, [{ field: "body", problem: "must be a JSON object" }]);
    });
  }

  it("drops unknown fields from the normalised submission", () => {
    const result = parseSubmission({ ...base, score: 10 });
    assert.equal("score" in result.submission, false);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import { runEvaluation, tidyReport, hasValidScore } from "../src/evaluation/evaluate.js";
import { fakeModel, hangingModel, SAMPLE_REPORT } from "./fakeModel.js";

const submission = {
  topic: "Git",
  difficulty: "beginner",
  question: "What does git rebase do?",
  candidateAnswer: "It replays your commits on top of another branch.",
};

const rejectsWithCode = (promise, code) => assert.rejects(promise, (err) => err.code === code);

describe("runEvaluation", () => {
  it("returns the report text from an AIMessage", async () => {
    const llm = fakeModel(new AIMessage(SAMPLE_REPORT));
    assert.equal(await runEvaluation(llm, submission), SAMPLE_REPORT);
  });

  it("joins text parts when the model returns content blocks", async () => {
    const [head, ...rest] = SAMPLE_REPORT.split("\n");
    const llm = fakeModel(
      new AIMessage({ content: [{ type: "text", text: head + "\n" }, { type: "text", text: rest.join("\n") }] }),
    );
    assert.equal(await runEvaluation(llm, submission), SAMPLE_REPORT);
  });

  it("calls invoke exactly once with system + human messages and an abort signal", async () => {
    const llm = fakeModel();
    await runEvaluation(llm, submission);
    assert.equal(llm.calls.length, 1);
    const { messages, options } = llm.calls[0];
    assert.deepEqual(messages.map(([role]) => role), ["system", "human"]);
    assert.ok(options.signal instanceof AbortSignal);
  });

  it("strips markdown fences and bold markers the model may add", async () => {
    const llm = fakeModel("```text\n**Score:** 7/10\nVerdict: Correct - fine.\n```");
    assert.equal(await runEvaluation(llm, submission), "Score: 7/10\nVerdict: Correct - fine.");
  });

  it("wraps a thrown provider error as MODEL_UNAVAILABLE", async () => {
    const llm = fakeModel(() => {
      throw new Error("429 Resource exhausted");
    });
    await rejectsWithCode(runEvaluation(llm, submission), "MODEL_UNAVAILABLE");
  });

  it("reports MODEL_TIMEOUT when the model does not answer in time", async () => {
    await rejectsWithCode(runEvaluation(hangingModel(), submission, { timeoutMs: 20 }), "MODEL_TIMEOUT");
  });

  for (const blank of ["", "   \n", new AIMessage({ content: [{ type: "image_url", image_url: "x" }] })]) {
    it(`reports MODEL_EMPTY for ${blank instanceof AIMessage ? "a message with no text blocks" : JSON.stringify(blank)}`, async () => {
      await rejectsWithCode(runEvaluation(fakeModel(blank), submission), "MODEL_EMPTY");
    });
  }

  it("reports MODEL_MALFORMED when the reply has no score line", async () => {
    await rejectsWithCode(runEvaluation(fakeModel("Great answer, well done!"), submission), "MODEL_MALFORMED");
  });
});

describe("report helpers", () => {
  it("hasValidScore accepts 0..10 and rejects anything else", () => {
    assert.equal(hasValidScore("Score: 0/10"), true);
    assert.equal(hasValidScore("Verdict: x\nScore: 10 / 10"), true);
    assert.equal(hasValidScore("Score: 11/10"), false);
    assert.equal(hasValidScore("Score: 7/100"), false);
    assert.equal(hasValidScore("Score: seven"), false);
  });

  it("tidyReport leaves clean text untouched", () => {
    assert.equal(tidyReport(SAMPLE_REPORT), SAMPLE_REPORT);
  });
});

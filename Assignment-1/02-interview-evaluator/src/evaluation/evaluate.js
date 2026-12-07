import { messageToText } from "../llm/messageText.js";
import { composeEvaluationMessages } from "./rubric.js";

export const UPSTREAM_CODES = ["MODEL_UNAVAILABLE", "MODEL_TIMEOUT", "MODEL_EMPTY", "MODEL_MALFORMED"];

const SCORE_LINE = /^Score:\s*(\d{1,2})\s*\/\s*10\b/m;

const upstreamError = (code, message, cause) => Object.assign(new Error(message, { cause }), { code });

export const tidyReport = (text) =>
  text
    .replace(/^```[a-z]*\s*$/gim, "")
    .replace(/\*\*/g, "")
    .trim();

export const hasValidScore = (report) => {
  const match = report.match(SCORE_LINE);
  return Boolean(match) && Number(match[1]) <= 10;
};

export const runEvaluation = async (llm, submission, { timeoutMs = 45_000 } = {}) => {
  const signal = AbortSignal.timeout(timeoutMs);

  let message;
  try {
    message = await llm.invoke(composeEvaluationMessages(submission), { signal });
  } catch (err) {
    if (signal.aborted) {
      throw upstreamError("MODEL_TIMEOUT", `Gemini did not answer within ${timeoutMs} ms`, err);
    }
    throw upstreamError("MODEL_UNAVAILABLE", "Gemini request failed", err);
  }

  const report = tidyReport(messageToText(message));
  if (!report) throw upstreamError("MODEL_EMPTY", "Gemini returned no text");
  if (!hasValidScore(report)) {
    throw upstreamError("MODEL_MALFORMED", "Gemini reply did not contain a valid 'Score: N/10' line");
  }

  return report;
};

import { Router } from "express";
import { parseSubmission } from "../evaluation/submission.js";
import { runEvaluation, UPSTREAM_CODES } from "../evaluation/evaluate.js";
import { sendError } from "./errors.js";

export const interviewRoutes = ({ llm, timeoutMs }) => {
  const router = Router();

  router.post("/evaluate", async (req, res, next) => {
    const parsed = parseSubmission(req.body);
    if (!parsed.ok) {
      return sendError(res, 400, "INVALID_INPUT", "The request body is not a valid submission", parsed.problems);
    }

    try {
      const response = await runEvaluation(llm, parsed.submission, { timeoutMs });
      return res.json({ response });
    } catch (err) {
      if (!UPSTREAM_CODES.includes(err.code)) return next(err);
      console.error(`[evaluate] ${err.code}: ${err.message}${err.cause ? ` (${err.cause.message})` : ""}`);
      return sendError(res, 502, err.code, "The evaluator model could not produce a report. Please try again.");
    }
  });

  return router;
};

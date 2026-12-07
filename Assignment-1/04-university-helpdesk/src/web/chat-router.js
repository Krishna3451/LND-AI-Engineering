import { Router } from "express";
import * as z from "zod";
import { countToolRuns, outlineSteps, readReply } from "../agent/reply-text.js";

export const MAX_PROMPT_CHARS = 1500;

export const chatRequestSchema = z.object(
  {
    prompt: z
      .string({ error: (issue) => (issue.input === undefined ? "prompt is required" : "prompt must be a string") })
      .trim()
      .min(1, "prompt cannot be blank")
      .max(MAX_PROMPT_CHARS, `prompt cannot be longer than ${MAX_PROMPT_CHARS} characters`)
  },
  { error: "request body must be a JSON object" }
);

export const sendError = (res, status, code, message) => res.status(status).json({ error: { code, message } });

const UPSTREAM_MESSAGE = "The helpdesk could not get an answer from the AI service. Please try again later.";

export const createChatRouter = ({ helpdesk, timeoutMs, report, reportError }) => {
  const router = Router();
  let lastRequestId = 0;

  router.post("/chat", async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) return sendError(res, 400, "invalid_request", parsed.error.issues[0].message);

    const requestId = ++lastRequestId;
    const { prompt } = parsed.data;
    const signal = AbortSignal.timeout(timeoutMs);
    const startedAt = Date.now();
    report(`[chat] req#${requestId} prompt=${JSON.stringify(prompt)}`);

    let state;
    try {
      state = await helpdesk.invoke(
        { messages: [{ role: "user", content: prompt }] },
        { signal, recursionLimit: 10, configurable: { requestId } }
      );
    } catch (err) {
      if (signal.aborted) {
        reportError(`[chat] req#${requestId} timed out after ${timeoutMs} ms`);
        return sendError(res, 504, "upstream_timeout", "The helpdesk took too long to answer. Please try again.");
      }
      const status = err?.statusCode ?? err?.status;
      reportError(`[chat] req#${requestId} agent failed${status ? ` (HTTP ${status})` : ""}: ${err?.name ?? "Error"}: ${err?.message ?? err}`);
      return sendError(res, 502, "upstream_failure", UPSTREAM_MESSAGE);
    }

    report(
      `[chat] req#${requestId} steps: ${outlineSteps(state)} | tool runs: ${countToolRuns(state)} | ${Date.now() - startedAt} ms`
    );

    const reply = readReply(state);
    if (!reply) {
      reportError(`[chat] req#${requestId} agent finished without a text answer`);
      return sendError(res, 502, "upstream_failure", UPSTREAM_MESSAGE);
    }

    return res.json({ response: reply });
  });

  return router;
};

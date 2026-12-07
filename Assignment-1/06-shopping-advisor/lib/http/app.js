import express from "express";
import { finalReply, toolsUsed } from "../agent/finalReply.js";
import { parseChatRequest } from "./chatRequest.js";
import { sendProblem } from "./problems.js";

const RECURSION_LIMIT = 16;

const isTimeout = (error) => error?.name === "TimeoutError" || error?.name === "AbortError";

export const createShoppingApp = ({ advisor, timeoutMs = 90_000, log = console.log, logError = console.error }) => {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));

  app.post("/shopping/chat", async (req, res) => {
    const request = parseChatRequest(req.body);
    if (!request.ok) return sendProblem(res, 400, "invalid_request", "The request body failed validation.", request.issues);

    const startedAt = Date.now();
    let state;
    try {
      state = await advisor.invoke(
        { messages: [{ role: "user", content: request.prompt }] },
        { recursionLimit: RECURSION_LIMIT, signal: AbortSignal.timeout(timeoutMs) },
      );
    } catch (error) {
      logError("[advisor] agent run failed:", error);
      return isTimeout(error)
        ? sendProblem(res, 504, "advisor_timeout", "The shopping advisor took too long to answer. Please try again.")
        : sendProblem(res, 502, "advisor_unavailable", "The shopping advisor could not reach its AI or search service.");
    }

    const reply = finalReply(state);
    if (!reply) {
      logError("[advisor] agent finished without a text answer");
      return sendProblem(res, 502, "empty_answer", "The shopping advisor did not produce an answer.");
    }

    const used = toolsUsed(state);
    log(`[advisor] answered in ${Date.now() - startedAt} ms; tools used: ${used.length ? used.join(", ") : "none"}`);
    return res.json({ response: reply });
  });

  app.use((req, res) => sendProblem(res, 404, "not_found", `No route for ${req.method} ${req.path}.`));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.type === "entity.parse.failed") return sendProblem(res, 400, "malformed_json", "The request body is not valid JSON.");
    if (error?.type === "entity.too.large") return sendProblem(res, 413, "payload_too_large", "The request body is too large.");
    logError("[http] unexpected error:", error);
    return sendProblem(res, 500, "internal_error", "Something went wrong on our side.");
  });

  return app;
};

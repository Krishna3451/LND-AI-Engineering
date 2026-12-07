import express from "express";
import { readChatRequest } from "./chat-request.js";

const failure = (code, message, details) => ({ error: details ? { code, message, details } : { code, message } });

const isRateLimited = (error) =>
  [error?.status, error?.statusCode, error?.response?.status].includes(429) ||
  /\b429\b|RESOURCE_EXHAUSTED/i.test(String(error?.message));

export const makeServer = ({ ask, logError = console.error }) => {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "8kb" }));

  app.post("/expenses/chat", async (req, res) => {
    const parsed = readChatRequest(req.body);
    if (!parsed.ok) {
      return res.status(400).json(failure("INVALID_REQUEST", "The request body did not pass validation.", parsed.details));
    }

    let reply;
    try {
      reply = await ask(parsed.data);
    } catch (error) {
      logError(`[chat] agent run failed: ${error?.message ?? error}`);
      if (isRateLimited(error)) {
        return res.status(503).json(failure("MODEL_BUSY", "The language model is rate limited. Try again shortly."));
      }
      return res.status(502).json(failure("MODEL_FAILURE", "The assistant could not reach a usable answer."));
    }

    if (!reply) {
      logError("[chat] agent finished without a final text answer");
      return res.status(502).json(failure("EMPTY_REPLY", "The assistant returned no answer text."));
    }
    return res.json({ response: reply });
  });

  app.use((req, res) => res.status(404).json(failure("NOT_FOUND", `No route for ${req.method} ${req.path}`)));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.type === "entity.parse.failed") {
      return res.status(400).json(failure("MALFORMED_JSON", "The request body is not valid JSON."));
    }
    if (error?.type === "entity.too.large") {
      return res.status(413).json(failure("BODY_TOO_LARGE", "The request body exceeds 8kb."));
    }
    logError(`[http] unexpected error: ${error?.message ?? error}`);
    return res.status(500).json(failure("INTERNAL", "Something went wrong on the server."));
  });

  return app;
};

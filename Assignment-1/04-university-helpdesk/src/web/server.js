import express from "express";
import { createChatRouter, sendError } from "./chat-router.js";

export const buildServer = ({
  helpdesk,
  timeoutMs = 45_000,
  report = console.log,
  reportError = console.error
}) => {
  if (typeof helpdesk?.invoke !== "function") {
    throw new TypeError("buildServer needs a helpdesk agent with an invoke() method");
  }

  const app = express();
  app.use(express.json({ limit: "8kb" }));
  app.use("/helpdesk", createChatRouter({ helpdesk, timeoutMs, report, reportError }));

  app.use((req, res) => sendError(res, 404, "not_found", `No route for ${req.method} ${req.path}`));

  app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed") return sendError(res, 400, "malformed_json", "Request body is not valid JSON");
    if (err?.type === "entity.too.large") return sendError(res, 413, "payload_too_large", "Request body is too large");
    reportError("[server] unexpected error:", err);
    return sendError(res, 500, "internal_error", "Something went wrong on the helpdesk server");
  });

  return app;
};

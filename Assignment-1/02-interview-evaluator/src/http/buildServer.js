import express from "express";
import { interviewRoutes } from "./interviewRoutes.js";
import { sendError } from "./errors.js";

export const buildServer = ({ llm, timeoutMs }) => {
  const server = express();
  server.disable("x-powered-by");
  server.use(express.json({ limit: "32kb" }));

  server.use("/interview", interviewRoutes({ llm, timeoutMs }));

  server.use((req, res) => sendError(res, 404, "NOT_FOUND", `No route for ${req.method} ${req.path}`));

  server.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === "entity.parse.failed") {
      return sendError(res, 400, "INVALID_JSON", "The request body is not valid JSON");
    }
    if (err.type === "entity.too.large") {
      return sendError(res, 413, "PAYLOAD_TOO_LARGE", "The request body exceeds 32kb");
    }
    console.error("[server] unexpected error:", err);
    return sendError(res, 500, "INTERNAL_ERROR", "Something went wrong on our side");
  });

  return server;
};

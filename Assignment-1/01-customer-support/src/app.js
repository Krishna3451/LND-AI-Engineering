import express from "express";
import { supportRoutes } from "./routes/supportRoutes.js";

export const BODY_LIMIT = "8kb";

export const buildServer = ({ draftReply, log = console.error }) => {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: BODY_LIMIT }));

  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.use("/support", supportRoutes({ draftReply, log }));

  app.use((req, res) => {
    res.status(404).json({ error: { code: "ROUTE_NOT_FOUND", message: `No route for ${req.method} ${req.path}` } });
  });

  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: { code: "MALFORMED_JSON", message: "The request body is not valid JSON." } });
    }
    if (err.type === "entity.too.large") {
      return res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: `The request body exceeds ${BODY_LIMIT}.` } });
    }
    log("[server] unhandled error:", err);
    return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong on our side." } });
  });

  return app;
};

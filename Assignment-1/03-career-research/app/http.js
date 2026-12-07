import { randomUUID } from "node:crypto";
import express from "express";
import { parseProfile } from "./profile.js";

const sendError = (res, status, code, message, issues) =>
  res.status(status).json({ error: { code, message, ...(issues ? { issues } : {}) } });

const summarize = (issues) => issues.map(({ field, message }) => `${field} ${message}`).join("; ");

export const buildHttpApp = ({ analyze, log = console, newRequestId = () => randomUUID().slice(0, 8) }) => {
  const app = express();
  app.use(express.json({ limit: "32kb" }));

  app.post("/career/analyze", async (req, res) => {
    const parsed = parseProfile(req.body);
    if (!parsed.ok) {
      log.info(`[http] 400 rejected profile: ${summarize(parsed.issues)}`);
      return sendError(res, 400, "INVALID_PROFILE", `Invalid career profile: ${summarize(parsed.issues)}`, parsed.issues);
    }

    const { profile } = parsed;
    const requestId = newRequestId();
    const startedAt = Date.now();
    log.info(
      `[http] req=${requestId} analyze role=${JSON.stringify(profile.targetRole)} level=${JSON.stringify(profile.experienceLevel)} ` +
        `location=${JSON.stringify(profile.location)} skills=${profile.currentSkills.length} weeks=${profile.weeksAvailable}`,
    );

    try {
      const { report, evidence, citedCount } = await analyze(profile, requestId);
      log.info(
        `[http] req=${requestId} 200 in ${((Date.now() - startedAt) / 1000).toFixed(1)}s ` +
          `searches ok=${evidence.ok} empty=${evidence.empty} failed=${evidence.failed} sources=${evidence.sources.size} cited=${citedCount}`,
      );
      return res.json({ response: report });
    } catch (error) {
      if (!error?.status) {
        log.error(`[http] req=${requestId} 500 unexpected failure:`, error);
        return sendError(res, 500, "INTERNAL_ERROR", "Something went wrong while analysing the profile.");
      }
      const cause = error.cause ? ` | cause: ${error.cause.message ?? error.cause}` : "";
      log.error(`[http] req=${requestId} ${error.status} ${error.code}: ${error.message}${cause}`);
      return sendError(res, error.status, error.code, error.message);
    }
  });

  app.use((req, res) => sendError(res, 404, "NOT_FOUND", `No route for ${req.method} ${req.path}. Use POST /career/analyze.`));

  app.use((error, req, res, next) => {
    if (error?.type === "entity.parse.failed") {
      return sendError(res, 400, "MALFORMED_JSON", "The request body is not valid JSON.");
    }
    if (error?.type === "entity.too.large") {
      return sendError(res, 413, "BODY_TOO_LARGE", "The request body is larger than 32 KB.");
    }
    log.error("[http] unhandled error:", error);
    return sendError(res, 500, "INTERNAL_ERROR", "Something went wrong while analysing the profile.");
  });

  return app;
};

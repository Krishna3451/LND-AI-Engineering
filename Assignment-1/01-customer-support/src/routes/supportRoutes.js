import { Router } from "express";
import { parseTicket } from "../lib/ticketSchema.js";

const UPSTREAM_CODES = Object.freeze({
  timeout: "MODEL_TIMEOUT",
  request_failed: "MODEL_UNAVAILABLE",
  empty_output: "MODEL_EMPTY_REPLY",
});

export const supportRoutes = ({ draftReply, log }) => {
  const router = Router();

  router.post("/reply", async (req, res) => {
    const parsed = parseTicket(req.body);
    if (!parsed.ok) {
      return res.status(400).json({
        error: { code: "INVALID_TICKET", message: "The request body failed validation.", details: parsed.issues },
      });
    }

    try {
      const response = await draftReply(parsed.ticket);
      return res.status(200).json({ response });
    } catch (err) {
      const code = UPSTREAM_CODES[err.kind];
      if (!code) {
        log("[support/reply] unexpected failure:", err);
        return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong on our side." } });
      }
      const reason = err.cause ? `${err.cause.status ?? err.cause.name}: ${err.cause.message}` : `finishReason=${err.finishReason}`;
      log(`[support/reply] ${code} (${reason.slice(0, 200)})`);
      return res.status(502).json({
        error: { code, message: "The reply generator is unavailable right now. Please try again shortly." },
      });
    }
  });

  return router;
};

import { SUPPORTED_TONES } from "../knowledge/policy.js";

export const TEXT_LIMITS = Object.freeze({ customerName: 80, complaint: 1500 });

const typeName = (value) => (Array.isArray(value) ? "array" : typeof value);

const checkText = (field, raw) => {
  if (raw === undefined || raw === null) return `${field} is missing`;
  if (typeof raw !== "string") return `${field} must be a string, got ${typeName(raw)}`;
  const trimmed = raw.trim();
  if (!trimmed) return `${field} cannot be empty`;
  if (trimmed.length > TEXT_LIMITS[field]) return `${field} is longer than ${TEXT_LIMITS[field]} characters`;
  return null;
};

const checkTone = (raw) => {
  if (raw === undefined || raw === null) return "tone is missing";
  if (typeof raw !== "string") return `tone must be a string, got ${typeName(raw)}`;
  if (!SUPPORTED_TONES.includes(raw.trim().toLowerCase())) {
    return `tone must be one of ${SUPPORTED_TONES.join(" | ")}`;
  }
  return null;
};

export const parseTicket = (body) => {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, issues: [{ field: "body", message: "body must be a JSON object" }] };
  }

  const issues = [
    ["customerName", checkText("customerName", body.customerName)],
    ["complaint", checkText("complaint", body.complaint)],
    ["tone", checkTone(body.tone)],
  ]
    .filter(([, message]) => message !== null)
    .map(([field, message]) => ({ field, message }));

  if (issues.length) return { ok: false, issues };

  return {
    ok: true,
    ticket: {
      customerName: body.customerName.trim(),
      complaint: body.complaint.trim(),
      tone: body.tone.trim().toLowerCase(),
    },
  };
};

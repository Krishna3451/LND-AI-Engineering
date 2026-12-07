import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTicket, TEXT_LIMITS } from "../src/lib/ticketSchema.js";

const ticket = { customerName: "Meera", complaint: "The blender jar arrived cracked.", tone: "friendly" };

test("accepts a well-formed ticket and trims every field", () => {
  const result = parseTicket({ customerName: "  Meera ", complaint: "\tThe blender jar arrived cracked. ", tone: " Apologetic " });
  assert.deepEqual(result, {
    ok: true,
    ticket: { customerName: "Meera", complaint: "The blender jar arrived cracked.", tone: "apologetic" },
  });
});

test("ignores unknown extra fields", () => {
  const result = parseTicket({ ...ticket, orderId: "ZX-91", priority: "high" });
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result.ticket).sort(), ["complaint", "customerName", "tone"]);
});

for (const body of [undefined, null, "a string", 42, ["Meera"]]) {
  test(`rejects a non-object body: ${JSON.stringify(body) ?? "undefined"}`, () => {
    assert.deepEqual(parseTicket(body), { ok: false, issues: [{ field: "body", message: "body must be a JSON object" }] });
  });
}

test("reports every problem at once, in field order", () => {
  const result = parseTicket({});
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.issues.map((issue) => issue.field),
    ["customerName", "complaint", "tone"],
  );
});

const badTickets = [
  ["customerName", { ...ticket, customerName: undefined }, "customerName is missing"],
  ["customerName", { ...ticket, customerName: null }, "customerName is missing"],
  ["customerName", { ...ticket, customerName: 7 }, "customerName must be a string, got number"],
  ["customerName", { ...ticket, customerName: "   " }, "customerName cannot be empty"],
  ["customerName", { ...ticket, customerName: "M".repeat(TEXT_LIMITS.customerName + 1) }, "customerName is longer than 80 characters"],
  ["complaint", { ...ticket, complaint: "" }, "complaint cannot be empty"],
  ["complaint", { ...ticket, complaint: " \n\t " }, "complaint cannot be empty"],
  ["complaint", { ...ticket, complaint: ["broken"] }, "complaint must be a string, got array"],
  ["complaint", { ...ticket, complaint: { text: "broken" } }, "complaint must be a string, got object"],
  ["complaint", { ...ticket, complaint: "x".repeat(TEXT_LIMITS.complaint + 1) }, "complaint is longer than 1500 characters"],
  ["tone", { ...ticket, tone: undefined }, "tone is missing"],
  ["tone", { ...ticket, tone: true }, "tone must be a string, got boolean"],
  ["tone", { ...ticket, tone: "rude" }, "tone must be one of professional | friendly | apologetic"],
  ["tone", { ...ticket, tone: "" }, "tone must be one of professional | friendly | apologetic"],
];

for (const [field, body, message] of badTickets) {
  test(`flags ${field}: ${message}`, () => {
    assert.deepEqual(parseTicket(body), { ok: false, issues: [{ field, message }] });
  });
}

test("accepts text exactly at the length limits", () => {
  const result = parseTicket({
    ...ticket,
    customerName: "N".repeat(TEXT_LIMITS.customerName),
    complaint: "c".repeat(TEXT_LIMITS.complaint),
  });
  assert.equal(result.ok, true);
});

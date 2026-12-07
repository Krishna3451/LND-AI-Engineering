export const POLICY_CLAUSES = Object.freeze([
  { topic: "RETURNS", rule: "Returns are accepted within seven days of delivery." },
  { topic: "REFUNDS", rule: "Refunds take five to seven business days after approval." },
  { topic: "DAMAGED ITEMS", rule: "Damaged products are eligible for replacement after verification." },
  { topic: "CANCELLATIONS", rule: "Orders may be cancelled only before shipment." },
]);

export const TONE_STYLES = Object.freeze({
  professional: "Courteous and precise. Open with \"Hello <name>,\". Short, businesslike sentences.",
  friendly: "Relaxed and warm, like a helpful person rather than a form letter. Open with \"Hi <name>,\".",
  apologetic: "Start by sincerely saying sorry for the trouble, then explain calmly. Open with \"Dear <name>,\".",
});

export const SUPPORTED_TONES = Object.freeze(Object.keys(TONE_STYLES));

const REQUIRED_FIELDS = {
  topic: 80,
  difficulty: 40,
  question: 2000,
  candidateAnswer: 6000,
};
const REFERENCE_MAX = 6000;

const inspectText = (field, value, max) => {
  if (value === undefined || value === null) return { field, problem: "is required" };
  if (typeof value !== "string") return { field, problem: "must be a string" };
  const text = value.trim();
  if (!text) return { field, problem: "must not be empty or whitespace" };
  if (text.length > max) return { field, problem: `must be ${max} characters or fewer` };
  return null;
};

export const parseSubmission = (body) => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, problems: [{ field: "body", problem: "must be a JSON object" }] };
  }

  const problems = Object.entries(REQUIRED_FIELDS)
    .map(([field, max]) => inspectText(field, body[field], max))
    .filter(Boolean);

  const hasReference = body.referenceAnswer !== undefined && body.referenceAnswer !== null;
  if (hasReference) {
    const referenceProblem = inspectText("referenceAnswer", body.referenceAnswer, REFERENCE_MAX);
    if (referenceProblem) problems.push(referenceProblem);
  }

  if (problems.length) return { ok: false, problems };

  const submission = Object.fromEntries(
    Object.keys(REQUIRED_FIELDS).map((field) => [field, body[field].trim()]),
  );
  if (hasReference) submission.referenceAnswer = body.referenceAnswer.trim();

  return { ok: true, submission };
};

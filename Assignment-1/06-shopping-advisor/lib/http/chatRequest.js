import { z } from "zod";

export const PROMPT_MAX_CHARS = 3000;

const ChatRequest = z.object(
  {
    prompt: z
      .string({ error: "prompt is required and must be a string" })
      .trim()
      .min(1, "prompt cannot be empty or only whitespace")
      .max(PROMPT_MAX_CHARS, `prompt must be ${PROMPT_MAX_CHARS} characters or fewer`),
  },
  { error: "request body must be a JSON object like {\"prompt\": \"...\"}" },
);

export const parseChatRequest = (body) => {
  const parsed = ChatRequest.safeParse(body);
  if (parsed.success) return { ok: true, prompt: parsed.data.prompt };

  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => ({ field: issue.path.join(".") || "body", problem: issue.message })),
  };
};

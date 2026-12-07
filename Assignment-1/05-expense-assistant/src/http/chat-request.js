import { z } from "zod";

export const PROMPT_MAX_CHARS = 1000;

export const chatRequest = z.object(
  {
    prompt: z
      .string({ error: "prompt must be a string" })
      .trim()
      .min(1, "prompt cannot be empty")
      .max(PROMPT_MAX_CHARS, `prompt is limited to ${PROMPT_MAX_CHARS} characters`),
    authorizeAddExpense: z.boolean({ error: "authorizeAddExpense must be true or false" }).default(false),
  },
  { error: "request body must be a JSON object" },
);

export const readChatRequest = (body) => {
  const result = chatRequest.safeParse(body);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    details: result.error.issues.map((issue) => ({
      field: issue.path.length ? issue.path.join(".") : "body",
      message: issue.message,
    })),
  };
};

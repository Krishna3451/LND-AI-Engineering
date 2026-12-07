import * as z from "zod";

const envSchema = z.object({
  GEMINI_API_KEY: z.string({ error: "GEMINI_API_KEY is not set" }).trim().min(1, "GEMINI_API_KEY is empty"),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3104),
  HELPDESK_TIMEOUT_MS: z.coerce.number().int().positive().default(45_000)
});

export const readConfig = (env = process.env) => {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid configuration (see .env.example):\n  ${problems.join("\n  ")}`);
  }
  const { GEMINI_API_KEY, GEMINI_MODEL, PORT, HELPDESK_TIMEOUT_MS } = parsed.data;
  return { apiKey: GEMINI_API_KEY, model: GEMINI_MODEL, port: PORT, timeoutMs: HELPDESK_TIMEOUT_MS };
};

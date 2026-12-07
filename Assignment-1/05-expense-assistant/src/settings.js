export const DEFAULT_MODEL = "gemini-2.5-flash";
export const DEFAULT_PORT = 3105;

export const loadSettings = (env) => {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const port = env.PORT?.trim() ? Number(env.PORT) : DEFAULT_PORT;

  const problems = [];
  if (!apiKey) problems.push("GEMINI_API_KEY is not set (copy .env.example to .env and fill it in)");
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("PORT must be an integer from 1 to 65535");
  if (problems.length) throw new Error(problems.join("; "));

  return { apiKey, model, port };
};

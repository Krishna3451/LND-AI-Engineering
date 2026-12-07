export const DEFAULT_MODEL = "gemini-2.5-flash";
export const DEFAULT_PORT = 3103;

const REQUIRED_KEYS = ["GEMINI_API_KEY", "TAVILY_API_KEY"];

export const readConfig = (env) => {
  const missing = REQUIRED_KEYS.filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing ${missing.join(" and ")}. Copy .env.example to .env and fill in your keys.`);
  }

  const port = env.PORT?.trim() ? Number(env.PORT) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be a whole number between 1 and 65535.");
  }

  return {
    geminiApiKey: env.GEMINI_API_KEY.trim(),
    geminiModel: env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    tavilyApiKey: env.TAVILY_API_KEY.trim(),
    port,
  };
};

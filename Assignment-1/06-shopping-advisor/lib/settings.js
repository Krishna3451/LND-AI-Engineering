const REQUIRED = ["GEMINI_API_KEY", "GEMINI_MODEL", "TAVILY_API_KEY"];
const DEFAULT_PORT = 3106;

export const readSettings = (env = process.env) => {
  const missing = REQUIRED.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`);
  }

  const port = env.PORT?.trim() ? Number(env.PORT) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer between 1 and 65535, got "${env.PORT}"`);
  }

  return {
    geminiKey: env.GEMINI_API_KEY.trim(),
    geminiModel: env.GEMINI_MODEL.trim(),
    tavilyKey: env.TAVILY_API_KEY.trim(),
    port,
  };
};

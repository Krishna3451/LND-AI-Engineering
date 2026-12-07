const DEFAULT_PORT = 3101;

export const readSettings = (env) => {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const modelName = env.GEMINI_MODEL?.trim();

  const absent = [!apiKey && "GEMINI_API_KEY", !modelName && "GEMINI_MODEL"].filter(Boolean);
  if (absent.length) {
    throw new Error(`set ${absent.join(" and ")} in .env (see .env.example)`);
  }

  const rawPort = env.PORT?.trim();
  const port = rawPort ? Number(rawPort) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a whole number from 1 to 65535, received "${rawPort}"`);
  }

  return { apiKey, modelName, port };
};

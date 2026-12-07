import { config as loadDotenv } from "dotenv";
import { readSettings } from "../src/lib/settings.js";
import { createGeminiClient } from "../src/lib/geminiClient.js";

loadDotenv({ quiet: true });

try {
  const { apiKey, modelName } = readSettings(process.env);
  const genai = createGeminiClient(apiKey);
  const startedAt = performance.now();
  const result = await genai.models.generateContent({
    model: modelName,
    contents: "What is 2 + 3? Answer with the number only.",
  });
  const elapsed = Math.round(performance.now() - startedAt);
  console.log(`${modelName} answered "${result.text?.trim() || "(nothing)"}" in ${elapsed} ms`);
} catch (err) {
  console.error(`Ping failed: ${err.message}`);
  process.exit(1);
}

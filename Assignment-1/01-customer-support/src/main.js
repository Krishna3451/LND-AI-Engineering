import { config as loadDotenv } from "dotenv";
import { buildServer } from "./app.js";
import { readSettings } from "./lib/settings.js";
import { createGeminiClient } from "./lib/geminiClient.js";
import { createReplyDrafter } from "./services/replyDrafter.js";

loadDotenv({ quiet: true });

let settings;
try {
  settings = readSettings(process.env);
} catch (err) {
  console.error(`Cannot start: ${err.message}`);
  process.exit(1);
}

const genai = createGeminiClient(settings.apiKey);
const draftReply = createReplyDrafter({ genai, modelName: settings.modelName });
const app = buildServer({ draftReply });

app.listen(settings.port, (err) => {
  if (err) {
    console.error(`Cannot listen on port ${settings.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Support reply service ready at http://localhost:${settings.port} (model ${settings.modelName}, API key loaded)`);
});

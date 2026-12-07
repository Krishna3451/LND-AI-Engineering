import "dotenv/config";
import { ChatGoogle } from "@langchain/google";
import { buildAdvisor } from "./lib/agent/advisor.js";
import { createMarketSearch } from "./lib/agent/marketSearch.js";
import { createShoppingApp } from "./lib/http/app.js";
import { readSettings } from "./lib/settings.js";

let settings;
try {
  settings = readSettings();
} catch (error) {
  console.error(`[startup] ${error.message}`);
  process.exit(1);
}

const model = new ChatGoogle({
  model: settings.geminiModel,
  apiKey: settings.geminiKey,
  temperature: 0,
  maxOutputTokens: 2048,
  maxRetries: 2,
});

const advisor = buildAdvisor({ model, webSearch: createMarketSearch({ apiKey: settings.tavilyKey }) });

const server = createShoppingApp({ advisor }).listen(settings.port, () => {
  console.log(`[startup] shopping advisor ready on http://localhost:${settings.port} (POST /shopping/chat)`);
});

server.on("error", (error) => {
  console.error(`[startup] could not listen on port ${settings.port}: ${error.message}`);
  process.exit(1);
});

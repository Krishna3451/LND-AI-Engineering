import "dotenv/config";
import { ChatGoogle } from "@langchain/google";
import { TavilySearch } from "@langchain/tavily";
import { readConfig } from "./config.js";
import { buildHttpApp } from "./http.js";
import { buildScout, runScout } from "./scout.js";

let config;
try {
  config = readConfig(process.env);
} catch (error) {
  console.error(`[boot] ${error.message}`);
  process.exit(1);
}

const model = new ChatGoogle({
  model: config.geminiModel,
  apiKey: config.geminiApiKey,
  temperature: 0.4,
  maxRetries: 2,
});

const searchTool = new TavilySearch({
  tavilyApiKey: config.tavilyApiKey,
  maxResults: 6,
  topic: "general",
  searchDepth: "advanced",
  includeAnswer: false,
  includeRawContent: false,
});

const agent = buildScout({ model, searchTool });
const app = buildHttpApp({ analyze: (profile, requestId) => runScout({ agent, profile, requestId }) });

const server = app.listen(config.port, () => {
  console.info(`[boot] Skill Gap Scout on http://localhost:${config.port} | model=${config.geminiModel} | POST /career/analyze`);
});

server.on("error", (error) => {
  console.error(`[boot] could not start server: ${error.message}`);
  process.exit(1);
});

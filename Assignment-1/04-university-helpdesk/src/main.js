import "dotenv/config";
import { ChatGoogle } from "@langchain/google";
import { assembleHelpdesk } from "./agent/helpdesk.js";
import { readConfig } from "./config.js";
import { buildServer } from "./web/server.js";

let config;
try {
  config = readConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const llm = new ChatGoogle({ model: config.model, apiKey: config.apiKey, temperature: 0, maxRetries: 2 });
const helpdesk = assembleHelpdesk({ llm });
const app = buildServer({ helpdesk, timeoutMs: config.timeoutMs });

const server = app.listen(config.port, () => {
  console.log(`[server] campus helpdesk ready at http://localhost:${server.address().port} (model: ${config.model})`);
});

server.on("error", (err) => {
  console.error(`[server] could not start: ${err.message}`);
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    console.log(`[server] ${signal} received, closing`);
    server.close(() => process.exit(0));
  });
}

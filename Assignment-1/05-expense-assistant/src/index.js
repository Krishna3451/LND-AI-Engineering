import { config } from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { createExpenseAssistant } from "./agent/assistant.js";
import { makeServer } from "./http/server.js";
import { openLedger } from "./ledger/book.js";
import { loadSettings } from "./settings.js";

config({ quiet: true });

const start = () => {
  const settings = loadSettings(process.env);
  const model = new ChatGoogle({ model: settings.model, apiKey: settings.apiKey, temperature: 0, maxRetries: 2 });
  const assistant = createExpenseAssistant({ model, ledger: openLedger() });

  const server = makeServer({ ask: assistant.ask }).listen(settings.port, () => {
    console.log(`Expense assistant on http://localhost:${settings.port}  model=${settings.model}`);
    console.log(`Registered tools: ${assistant.toolNames.join(", ")}`);
    console.log("add_expense writes to memory only; the ledger resets to the starter data on restart.");
  });
  server.on("error", (error) => {
    console.error(`Could not start server: ${error.message}`);
    process.exitCode = 1;
  });
};

try {
  start();
} catch (error) {
  console.error(`Startup aborted: ${error.message}`);
  process.exitCode = 1;
}

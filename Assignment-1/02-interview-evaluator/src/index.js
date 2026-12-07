import "dotenv/config";
import { readConfig } from "./config.js";
import { createGemini } from "./llm/gemini.js";
import { buildServer } from "./http/buildServer.js";

let config;
try {
  config = readConfig(process.env);
} catch (err) {
  console.error(`Configuration error: ${err.message}`);
  process.exit(1);
}

const llm = createGemini(config);

buildServer({ llm })
  .listen(config.port, () => {
    console.log(`Interview evaluator listening on http://localhost:${config.port} using ${config.model}`);
  })
  .on("error", (err) => {
    console.error(`Could not listen on port ${config.port}: ${err.message}`);
    process.exit(1);
  });

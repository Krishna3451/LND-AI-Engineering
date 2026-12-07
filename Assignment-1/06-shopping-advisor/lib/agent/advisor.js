import { createAgent } from "langchain";
import { CATALOGUE } from "../inventory/products.js";
import { ADVISOR_INSTRUCTIONS } from "./instructions.js";
import { buildStoreTools } from "./storeTools.js";
import { createToolTrace } from "./toolTrace.js";

export const buildAdvisor = ({ model, webSearch, items = CATALOGUE, trace = createToolTrace() }) =>
  createAgent({
    model,
    tools: [...buildStoreTools(items), webSearch],
    systemPrompt: ADVISOR_INSTRUCTIONS,
    middleware: [trace],
  });

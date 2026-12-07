import { ChatGoogle } from "@langchain/google";

export const createGemini = ({ apiKey, model }) =>
  new ChatGoogle({
    model,
    apiKey,
    temperature: 0.1,
    maxOutputTokens: 2048,
    maxRetries: 1,
  });

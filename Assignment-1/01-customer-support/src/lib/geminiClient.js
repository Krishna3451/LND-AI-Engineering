import { GoogleGenAI } from "@google/genai";

export const createGeminiClient = (apiKey) => new GoogleGenAI({ apiKey });

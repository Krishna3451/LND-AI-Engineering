import { AIMessage, HumanMessage, createAgent } from "langchain";
import { composeBrief, researchInstructions } from "./brief.js";
import { collectEvidence, finalizeReport } from "./citations.js";
import { searchLedger } from "./searchLedger.js";

export const MAX_SEARCHES = 5;
export const AGENT_TIMEOUT_MS = 150_000;
const RECURSION_LIMIT = 20;

export const buildScout = ({ model, searchTool, log = console, maxSearches = MAX_SEARCHES }) =>
  createAgent({
    model,
    tools: [searchTool],
    systemPrompt: researchInstructions(maxSearches),
    middleware: [searchLedger({ log, budget: maxSearches })],
  });

export const scoutFailure = (code, status, message, cause) => Object.assign(new Error(message, { cause }), { code, status });

export const finalAnswer = (messages = []) => {
  const last = messages.at(-1);
  if (!AIMessage.isInstance(last) || last.tool_calls?.length) return "";
  if (typeof last.content === "string") return last.content.trim();
  return last.content
    .filter((block) => block?.type === "text" && !block.thought && typeof block.text === "string")
    .map((block) => block.text)
    .join("")
    .trim();
};

export const runScout = async ({
  agent,
  profile,
  requestId,
  timeoutMs = AGENT_TIMEOUT_MS,
  today = new Date().toISOString().slice(0, 10),
}) => {
  const signal = AbortSignal.timeout(timeoutMs);
  let state;
  try {
    state = await agent.invoke(
      { messages: [new HumanMessage(composeBrief(profile, today))] },
      { context: { requestId }, recursionLimit: RECURSION_LIMIT, signal },
    );
  } catch (error) {
    if (signal.aborted) {
      throw scoutFailure("AGENT_TIMEOUT", 504, `The research agent did not finish within ${timeoutMs / 1000}s.`, error);
    }
    throw scoutFailure("AGENT_FAILED", 502, "The research agent or the language model failed.", error);
  }

  const evidence = collectEvidence(state?.messages);
  if (evidence.attempted === 0) {
    throw scoutFailure("NO_RESEARCH", 502, "The model answered without running any search, so the answer was discarded.");
  }
  if (evidence.ok === 0 && evidence.failed > 0) {
    throw scoutFailure(
      "SEARCH_UNAVAILABLE",
      503,
      "Job-market search failed, so no grounded analysis could be produced. No report was generated to avoid unsupported claims.",
    );
  }

  const draft = finalAnswer(state.messages);
  if (!draft) throw scoutFailure("EMPTY_ANSWER", 502, "The model returned no final text.");

  const report = finalizeReport(draft, evidence);
  return { report: report.text, evidence, citedCount: report.citedCount };
};

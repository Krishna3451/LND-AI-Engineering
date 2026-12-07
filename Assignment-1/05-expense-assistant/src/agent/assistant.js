import { HumanMessage, createAgent } from "langchain";
import { auditToolCalls } from "./audit.js";
import { ASSISTANT_BRIEF } from "./brief.js";
import { finalReply } from "./reply.js";
import { APPROVAL_FLAG, buildToolkit } from "./toolkit.js";

const STEP_LIMIT = 12;

export const createExpenseAssistant = ({ model, ledger, log = console.log }) => {
  const tools = buildToolkit(ledger);
  const agent = createAgent({
    model,
    tools,
    systemPrompt: ASSISTANT_BRIEF,
    middleware: [auditToolCalls(log)],
  });

  const ask = async ({ prompt, authorizeAddExpense = false }) => {
    const state = await agent.invoke(
      { messages: [new HumanMessage(prompt)] },
      { configurable: { [APPROVAL_FLAG]: authorizeAddExpense }, recursionLimit: STEP_LIMIT },
    );
    return finalReply(state.messages);
  };

  return { ask, toolNames: tools.map((entry) => entry.name) };
};

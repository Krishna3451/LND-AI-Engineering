import { createAgent } from "langchain";
import { createTopicIndex } from "../campus/topic-index.js";
import { buildInstructions } from "./instructions.js";
import { makeLookupTool } from "./lookup-tool.js";

export const assembleHelpdesk = ({ llm, index = createTopicIndex(), report = console.log }) =>
  createAgent({
    model: llm,
    tools: [makeLookupTool({ index, report })],
    systemPrompt: buildInstructions(index.topics)
  });

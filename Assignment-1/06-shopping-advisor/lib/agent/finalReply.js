import { AIMessage, ToolMessage } from "langchain";

export const finalReply = (state) => {
  const last = state?.messages?.at(-1);
  if (!AIMessage.isInstance(last) || last.tool_calls?.length) return null;

  const text = last.contentBlocks
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("")
    .trim();
  return text || null;
};

export const toolsUsed = (state) =>
  (state?.messages ?? []).filter((message) => ToolMessage.isInstance(message)).map((message) => message.name);

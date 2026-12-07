import { AIMessage } from "langchain";

export const finalReply = (messages) => {
  const last = Array.isArray(messages) ? messages.at(-1) : undefined;
  if (!AIMessage.isInstance(last) || last.tool_calls?.length) return null;
  const text = last.text.trim();
  return text.length > 0 ? text : null;
};

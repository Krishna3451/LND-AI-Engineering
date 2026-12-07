const roleToKind = { assistant: "ai", user: "human", tool: "tool", system: "system" };

const kindOf = (message) => message?.type ?? roleToKind[message?.role] ?? "unknown";

const textOf = (content) => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("");
};

export const readReply = (state) => {
  const last = state?.messages?.at?.(-1);
  if (kindOf(last) !== "ai" || last.tool_calls?.length) return "";
  return textOf(last.content).trim();
};

export const outlineSteps = (state) =>
  (state?.messages ?? [])
    .map((message) => {
      const kind = kindOf(message);
      const calls = message?.tool_calls?.length;
      return kind === "ai" && calls ? `ai(${calls} tool call${calls > 1 ? "s" : ""})` : kind;
    })
    .join(" > ");

export const countToolRuns = (state) =>
  (state?.messages ?? []).filter((message) => kindOf(message) === "tool").length;

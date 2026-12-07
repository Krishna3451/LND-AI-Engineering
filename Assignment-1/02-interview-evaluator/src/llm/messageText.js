const partText = (part) => {
  if (typeof part === "string") return part;
  return part?.type === "text" && typeof part.text === "string" ? part.text : "";
};

export const messageToText = (message) => {
  if (typeof message === "string") return message;
  if (typeof message?.text === "string") return message.text;
  const { content } = message ?? {};
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.map(partText).join("") : "";
};

import { createMiddleware } from "langchain";

const PREVIEW_LIMIT = 280;

const preview = (content) => {
  const text = typeof content === "string" ? content : JSON.stringify(content);
  return text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}…` : text;
};

export const describeToolRun = ({ name, args, outcome, elapsedMs }) =>
  `[tool] ${name} called with ${JSON.stringify(args ?? {})} returned ${outcome} in ${elapsedMs} ms`;

export const auditToolCalls = (log = console.log) =>
  createMiddleware({
    name: "ToolAudit",
    wrapToolCall: async (request, handler) => {
      const { name, args } = request.toolCall;
      const startedAt = Date.now();
      try {
        const result = await handler(request);
        const outcome = result?.content === undefined ? "a command" : preview(result.content);
        log(describeToolRun({ name, args, outcome, elapsedMs: Date.now() - startedAt }));
        return result;
      } catch (error) {
        log(describeToolRun({ name, args, outcome: `an error (${error.message})`, elapsedMs: Date.now() - startedAt }));
        throw error;
      }
    },
  });

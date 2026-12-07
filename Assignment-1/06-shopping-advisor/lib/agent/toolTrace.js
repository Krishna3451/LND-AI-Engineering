import { createMiddleware, ToolMessage } from "langchain";

const PREVIEW_LIMIT = 220;

const clip = (text) => (text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}...` : text);

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export const describeOutcome = (result) => {
  if (!ToolMessage.isInstance(result)) return "returned a non-message result";

  const text = typeof result.content === "string" ? result.content : JSON.stringify(result.content);
  const data = parseJson(text);

  if (result.status === "error" || data?.error) return `reported an error: ${clip(String(data?.error ?? text))}`;
  if (Array.isArray(data?.results)) {
    const links = data.results.map((hit) => hit.url).filter(Boolean);
    return `got ${links.length} web result(s): ${links.join(" | ") || "none"}`;
  }
  return `returned ${clip(text)}`;
};

export const createToolTrace = ({ write = console.log, clock = () => performance.now() } = {}) =>
  createMiddleware({
    name: "ToolTrace",
    wrapToolCall: async (request, handler) => {
      const { name, args, id } = request.toolCall;
      write(`[tool] running ${name} with ${JSON.stringify(args)}`);
      const startedAt = clock();
      const took = () => `${Math.round(clock() - startedAt)} ms`;

      try {
        const result = await handler(request);
        write(`[tool] ${name} finished in ${took()} and ${describeOutcome(result)}`);
        return result;
      } catch (error) {
        write(`[tool] ${name} crashed after ${took()}: ${error?.message ?? error}`);
        return new ToolMessage({
          content: JSON.stringify({ error: `${name} could not run. Tell the shopper this information is unavailable right now.` }),
          tool_call_id: id,
          name,
          status: "error",
        });
      }
    },
  });

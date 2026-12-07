import { composePrompt } from "./promptComposer.js";

export const GENERATION_SETTINGS = Object.freeze({ temperature: 0.25, topP: 0.9 });
export const DEFAULT_TIMEOUT_MS = 25_000;

export const upstreamFailure = (kind, details = {}) =>
  Object.assign(new Error(`Gemini call failed: ${kind}`), { kind, ...details });

const settleBefore = (signal, promise) =>
  new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });

export const createReplyDrafter = ({ genai, modelName, timeoutMs = DEFAULT_TIMEOUT_MS }) =>
  async (ticket) => {
    const { systemInstruction, userMessage } = composePrompt(ticket);
    const abortSignal = AbortSignal.timeout(timeoutMs);

    let result;
    try {
      const call = Promise.resolve().then(() =>
        genai.models.generateContent({
          model: modelName,
          contents: userMessage,
          config: { ...GENERATION_SETTINGS, systemInstruction, abortSignal },
        }),
      );
      result = await settleBefore(abortSignal, call);
    } catch (cause) {
      throw upstreamFailure(abortSignal.aborted ? "timeout" : "request_failed", { cause });
    }

    const reply = typeof result?.text === "string" ? result.text.trim() : "";
    if (!reply) {
      throw upstreamFailure("empty_output", { finishReason: result?.candidates?.[0]?.finishReason ?? "unknown" });
    }
    return reply;
  };

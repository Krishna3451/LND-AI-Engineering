export const SAMPLE_REPORT = [
  "Score: 7/10",
  "Verdict: Partially correct - covers the basics but skips trade-offs.",
  "Strengths: Explains the main idea clearly.",
  "Missing concepts: Does not mention cost or failure modes.",
  "Improved answer: A fuller answer would also cover trade-offs.",
  "Follow-up: When would you avoid this approach?",
].join("\n");

export const fakeModel = (behaviour = SAMPLE_REPORT) => {
  const calls = [];
  return {
    calls,
    invoke: async (messages, options) => {
      calls.push({ messages, options });
      if (typeof behaviour === "function") return behaviour(messages, options);
      return behaviour;
    },
  };
};

export const hangingModel = () =>
  fakeModel(
    (_messages, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      }),
  );

import { buildServer } from "../src/app.js";
import { createReplyDrafter } from "../src/services/replyDrafter.js";

export const stubGenai = (respond) => {
  const requests = [];
  return {
    requests,
    models: {
      generateContent: async (request) => {
        requests.push(request);
        return respond(request);
      },
    },
  };
};

export const startTestServer = async ({ respond, timeoutMs } = {}) => {
  const genai = stubGenai(respond ?? (() => ({ text: "Hello there, a stub reply." })));
  const logged = [];
  const draftReply = createReplyDrafter({ genai, modelName: "stub-model", timeoutMs });
  const app = buildServer({ draftReply, log: (...parts) => logged.push(parts) });

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const send = async (path, { method = "POST", body, rawBody, headers } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    return { status: res.status, json: await res.json() };
  };

  const stop = () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));

  return { genai, logged, send, stop };
};

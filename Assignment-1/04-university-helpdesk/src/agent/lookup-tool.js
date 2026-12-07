import { tool } from "langchain";
import * as z from "zod";
import { createTopicIndex } from "../campus/topic-index.js";

export const LOOKUP_TOOL_NAME = "get_university_information";

const describeLookup = (topics) =>
  `Fetches the official university record for one helpdesk topic. ` +
  `Recorded topics: ${topics.join(", ")}. ` +
  `Send one topic per call; when a student asks about two topics, make two calls. ` +
  `Returns the stored policy text, or a NO RECORD notice when the university has nothing on that topic.`;

const formatHit = (matches) =>
  matches.map(({ topic, information }) => `RECORD [${topic}]: ${information}`).join("\n");

const formatMiss = (query, topics) =>
  `NO RECORD: the university has no stored information about "${query}". ` +
  `Recorded topics are: ${topics.join(", ")}. Tell the student this is unavailable; do not guess.`;

export const makeLookupTool = ({ index = createTopicIndex(), report = console.log } = {}) =>
  tool(
    async ({ topic }, config) => {
      const { query, matches } = index.find(topic);
      const requestTag = config?.configurable?.requestId ? ` req#${config.configurable.requestId}` : "";
      const outcome = matches.length ? matches.map((m) => m.topic).join(" + ") : "nothing (no record)";
      report(`[tool]${requestTag} ${LOOKUP_TOOL_NAME} topic=${JSON.stringify(query)} | matched: ${outcome}`);
      return matches.length ? formatHit(matches) : formatMiss(query, index.topics);
    },
    {
      name: LOOKUP_TOOL_NAME,
      description: describeLookup(index.topics),
      schema: z.object({
        topic: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .describe(`The single university topic to look up, ideally one of: ${index.topics.join(", ")}`)
      })
    }
  );

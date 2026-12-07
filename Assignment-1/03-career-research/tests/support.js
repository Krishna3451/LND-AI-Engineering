import { TavilySearch } from "@langchain/tavily";

export const recordingLog = () => {
  const lines = [];
  const push = (level) => (...parts) => lines.push(`${level} ${parts.map(String).join(" ")}`);
  return { lines, info: push("info"), error: push("error") };
};

export const posting = (slug, title = `Posting ${slug}`) => ({
  title,
  url: `https://jobs.example.org/${slug}`,
  content: `${title}: requirements include TypeScript, testing and cloud basics.`,
  published_date: "2026-11-20",
  score: 0.8,
});

export const fakeTavily = (respond) => {
  const queries = [];
  const tool = new TavilySearch({
    maxResults: 6,
    apiWrapper: {
      rawResults: async (params) => {
        queries.push(params.query);
        return respond(params.query, queries.length);
      },
    },
  });
  return { tool, queries };
};

export const sampleProfile = (overrides = {}) => ({
  targetRole: "Data Analyst",
  currentSkills: ["Excel", "SQL"],
  experienceLevel: "Entry level",
  location: "Toronto, Canada",
  weeksAvailable: 4,
  ...overrides,
});

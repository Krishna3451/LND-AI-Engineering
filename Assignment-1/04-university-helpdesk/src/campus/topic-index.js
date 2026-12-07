import { topicVocabulary, universityInformation } from "./records.js";

const stem = (word) => {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
};

export const toTerms = (text) => {
  const words = String(text ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const pairs = words.slice(1).map((word, i) => words[i] + word);
  return [...words, ...pairs].map(stem);
};

export const createTopicIndex = (records = universityInformation, vocabulary = topicVocabulary) => {
  const termToTopic = new Map();
  for (const { topic } of records) {
    for (const term of [topic, ...(vocabulary[topic] ?? [])].flatMap(toTerms)) {
      if (!termToTopic.has(term)) termToTopic.set(term, topic);
    }
  }

  const topics = records.map((record) => record.topic);

  const find = (query) => {
    const hitTopics = new Set(toTerms(query).map((term) => termToTopic.get(term)).filter(Boolean));
    const matches = records.filter((record) => hitTopics.has(record.topic));
    return { query: String(query ?? "").trim(), matches };
  };

  return { topics, find };
};

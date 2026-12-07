import { ToolMessage } from "langchain";
import { SEARCH_TOOL, canonicalUrl } from "./searchLedger.js";

const THIN_EVIDENCE = 3;
const CITATION_GROUP = /[[(]\s*S:[0-9a-f]{6}(?:\s*[,;]\s*(?:S:)?[0-9a-f]{6})*\s*[\])]/g;
const BARE_KEY = /\bS:[0-9a-f]{6}\b/g;
const HEX_KEY = /[0-9a-f]{6}/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
const BARE_URL = /https?:\/\/[^\s<>()[\]"'`]+/g;
const TRAILING = /[.,;:!?*_]+$/;

export const collectEvidence = (messages = []) => {
  const evidence = { attempted: 0, ok: 0, empty: 0, failed: 0, skipped: 0, sources: new Map() };
  for (const message of messages) {
    if (!ToolMessage.isInstance(message) || message.name !== SEARCH_TOOL || !message.artifact) continue;
    const { outcome, sources = [] } = message.artifact;
    if (!(outcome in evidence)) continue;
    evidence[outcome] += 1;
    if (outcome !== "skipped") evidence.attempted += 1;
    for (const source of sources) {
      if (!evidence.sources.has(source.key)) evidence.sources.set(source.key, source);
    }
  }
  return evidence;
};

const resolveCitations = (draft, sources) => {
  const order = [];
  let unknownKeys = 0;
  const numberKeys = (keys) => {
    const numbers = keys.flatMap((key) => {
      if (!sources.has(key)) {
        unknownKeys += 1;
        return [];
      }
      if (!order.includes(key)) order.push(key);
      return [order.indexOf(key) + 1];
    });
    return numbers.length ? `[${[...new Set(numbers)].join(", ")}]` : "";
  };
  const text = draft
    .replace(CITATION_GROUP, (group) => numberKeys(group.match(HEX_KEY).map((hex) => `S:${hex}`)))
    .replace(BARE_KEY, (key) => numberKeys([key]));
  return { text, order, unknownKeys };
};

const policeLinks = (text, sources) => {
  const known = new Set([...sources.values()].map((source) => canonicalUrl(source.url)));
  let removed = 0;
  const withoutBadMarkdown = text.replace(MARKDOWN_LINK, (match, label, url) => {
    if (known.has(canonicalUrl(url))) return match;
    removed += 1;
    return label;
  });
  const cleaned = withoutBadMarkdown.replace(BARE_URL, (match) => {
    const url = match.replace(TRAILING, "");
    if (known.has(canonicalUrl(url))) return match;
    removed += 1;
    return `(link removed: not returned by search)${match.slice(url.length)}`;
  });
  return { text: cleaned, removed };
};

const sourceLine = (source, number) =>
  `${number}. ${source.title} — ${source.url}${source.published ? ` (published ${source.published})` : ""}`;

const sourcesSection = (order, sources) => {
  if (order.length) {
    return ["## Sources", ...order.map((key, index) => sourceLine(sources.get(key), index + 1))].join("\n");
  }
  if (sources.size) {
    return [
      "## Sources",
      "_No inline citations were made; these are all the results retrieved during research._",
      ...[...sources.values()].map((source, index) => sourceLine(source, index + 1)),
    ].join("\n");
  }
  return "## Sources\nNo sources were retrieved during this request.";
};

const evidenceNotes = (evidence) => {
  const notes = [];
  if (evidence.ok === 0) {
    notes.push(
      "> **Evidence note:** none of the searches returned usable results, so nothing below is backed by retrieved job-market data. Treat it as general guidance only.",
    );
  } else if (evidence.sources.size < THIN_EVIDENCE) {
    notes.push(
      `> **Evidence note:** only ${evidence.sources.size} source(s) were retrieved, a small sample that may not reflect the wider market.`,
    );
  }
  if (evidence.failed > 0 && evidence.ok > 0) {
    notes.push(`> **Evidence note:** ${evidence.failed} of ${evidence.attempted} searches failed, so research was incomplete.`);
  }
  return notes;
};

export const finalizeReport = (draft, evidence) => {
  const cited = resolveCitations(draft, evidence.sources);
  const policed = policeLinks(cited.text, evidence.sources);
  const parts = [...evidenceNotes(evidence), policed.text.trim(), sourcesSection(cited.order, evidence.sources)];

  if (policed.removed || cited.unknownKeys) {
    parts.push(
      `> **Citation check:** removed ${policed.removed} link(s) and ${cited.unknownKeys} citation key(s) that did not match any search result.`,
    );
  }

  return {
    text: parts.join("\n\n"),
    citedCount: cited.order.length,
    removedLinks: policed.removed,
    unknownKeys: cited.unknownKeys,
  };
};

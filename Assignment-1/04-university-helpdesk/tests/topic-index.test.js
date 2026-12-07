import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { universityInformation } from "../src/campus/records.js";
import { createTopicIndex, toTerms } from "../src/campus/topic-index.js";

const index = createTopicIndex();
const matchedTopics = (query) => index.find(query).matches.map((record) => record.topic);

describe("campus records", () => {
  it("keep the six starter policies from the brief", () => {
    assert.deepEqual(
      universityInformation.map((record) => record.topic),
      ["attendance", "examination", "fees", "library", "assignments", "scholarship"]
    );
    assert.equal(universityInformation[3].information, "The library is open from 8 AM to 10 PM.");
  });
});

describe("toTerms", () => {
  it("lowercases, strips punctuation, singularises and joins neighbouring words", () => {
    assert.deepEqual(toTerms("  End-Term   EXAMS! "), ["end", "term", "exam", "endterm", "termexam"]);
    assert.deepEqual(toTerms("libraries"), ["library"]);
    assert.deepEqual(toTerms(undefined), []);
  });
});

describe("createTopicIndex().find", () => {
  it("returns the exact policy text for every recorded topic name", () => {
    for (const record of universityInformation) {
      assert.deepEqual(index.find(record.topic).matches, [record]);
    }
  });

  for (const [query, expected] of [
    ["  LIBRARY  ", "library"],
    ["library closing time", "library"],
    ["Exams", "examination"],
    ["end term", "examination"],
    ["semester fee", "fees"],
    ["tuition deadline", "fees"],
    ["late submission penalty", "assignments"],
    ["minimum attendance", "attendance"],
    ["CGPA", "scholarship"],
    ["merit scholarships", "scholarship"]
  ]) {
    it(`maps "${query}" to ${expected}`, () => {
      assert.deepEqual(matchedTopics(query), [expected]);
    });
  }

  it("returns no matches for topics the university never recorded", () => {
    for (const query of ["hostel wifi password", "Wi-Fi", "canteen menu", "parking"]) {
      assert.deepEqual(index.find(query).matches, [], query);
    }
  });

  it("does not match on fragments of other words", () => {
    assert.deepEqual(matchedTopics("feedback form"), []);
    assert.deepEqual(matchedTopics("exampled"), []);
  });

  it("returns every record a combined query touches, in record order", () => {
    assert.deepEqual(matchedTopics("fees and exams"), ["examination", "fees"]);
  });

  it("echoes the trimmed query and handles blank input", () => {
    assert.deepEqual(index.find("   "), { query: "", matches: [] });
    assert.equal(index.find("  fees ").query, "fees");
  });

  it("answers from whatever records it is given", () => {
    const custom = createTopicIndex([{ topic: "library", information: "The library closes at 6 PM." }], {});
    assert.deepEqual(custom.topics, ["library"]);
    assert.equal(custom.find("library").matches[0].information, "The library closes at 6 PM.");
    assert.deepEqual(custom.find("fees").matches, []);
  });
});

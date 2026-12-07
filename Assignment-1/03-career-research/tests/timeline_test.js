import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paceFor, planTimeline } from "../app/timeline.js";

const labels = (weeks) => planTimeline(weeks).map((block) => block.label);

describe("planTimeline", () => {
  it("gives one block per week for short plans", () => {
    assert.deepEqual(labels(4), ["Week 1", "Week 2", "Week 3", "Week 4"]);
    assert.deepEqual(labels(1), ["Week 1"]);
  });

  it("pairs weeks for medium plans and lets the last block be shorter", () => {
    assert.deepEqual(labels(7), ["Weeks 1-2", "Weeks 3-4", "Weeks 5-6", "Week 7"]);
  });

  it("caps long plans at six phases that still cover every week", () => {
    const blocks = planTimeline(52);
    assert.equal(blocks.length, 6);
    assert.equal(blocks[0].start, 1);
    assert.equal(blocks.at(-1).end, 52);
    blocks.slice(1).forEach((block, index) => assert.equal(block.start, blocks[index].end + 1));
  });

  it("describes the pace for short, normal and long plans", () => {
    assert.match(paceFor(2), /^compressed/);
    assert.match(paceFor(4), /^steady/);
    assert.match(paceFor(20), /^extended/);
  });
});

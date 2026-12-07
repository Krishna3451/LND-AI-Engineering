import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AIMessage, fakeModel } from "langchain";
import { universityInformation } from "../src/campus/records.js";
import { assembleHelpdesk } from "../src/agent/helpdesk.js";
import { buildInstructions } from "../src/agent/instructions.js";
import { readReply } from "../src/agent/reply-text.js";

const userTurn = (content) => ({ messages: [{ role: "user", content }] });

describe("helpdesk instructions", () => {
  it("name the tool and every topic but leave the policy text to the tool", () => {
    const text = buildInstructions(universityInformation.map((record) => record.topic));
    assert.match(text, /get_university_information/);
    for (const { topic, information } of universityInformation) {
      assert.ok(text.includes(topic), topic);
      assert.ok(!text.includes(information), `policy leaked: ${information}`);
    }
    for (const fact of ["75%", "December", "8 AM", "10%"]) assert.ok(!text.includes(fact), fact);
  });
});

describe("createAgent with the lookup tool (fake model, no network)", () => {
  it("executes the tool once per requested topic and returns the model's final text", async () => {
    const llm = fakeModel()
      .respondWithTools([
        { name: "get_university_information", args: { topic: "exams" } },
        { name: "get_university_information", args: { topic: "fees" } }
      ])
      .respond(new AIMessage("Exams begin on December 15 and fees are due by December 5."));
    const lines = [];
    const helpdesk = assembleHelpdesk({ llm, report: (line) => lines.push(line) });

    const state = await helpdesk.invoke(userTurn("When do exams start and when are fees due?"), {
      configurable: { requestId: 11 }
    });

    assert.deepEqual(lines, [
      '[tool] req#11 get_university_information topic="exams" | matched: examination',
      '[tool] req#11 get_university_information topic="fees" | matched: fees'
    ]);
    const toolOutputs = state.messages.filter((message) => message.type === "tool").map((message) => message.content);
    assert.deepEqual(toolOutputs, [
      "RECORD [examination]: End-term examinations begin on December 15.",
      "RECORD [fees]: The semester fee payment deadline is December 5."
    ]);
    assert.equal(readReply(state), "Exams begin on December 15 and fees are due by December 5.");
    assert.equal(llm.callCount, 2);
  });

  it("hands the model a NO RECORD notice for topics the university never stored", async () => {
    const llm = fakeModel()
      .respondWithTools([{ name: "get_university_information", args: { topic: "hostel wifi password" } }])
      .respond((messages) => {
        const toolText = messages.at(-1).content;
        return new AIMessage(toolText.startsWith("NO RECORD") ? "The helpdesk has no information on that." : "unexpected");
      });
    const lines = [];
    const helpdesk = assembleHelpdesk({ llm, report: (line) => lines.push(line) });

    const state = await helpdesk.invoke(userTurn("What's the hostel Wi-Fi password?"));

    assert.equal(readReply(state), "The helpdesk has no information on that.");
    assert.match(lines[0], /topic="hostel wifi password" \| matched: nothing \(no record\)/);
  });

  it("puts the helpdesk instructions in front of the conversation", async () => {
    const llm = fakeModel().respond(new AIMessage("Hello!"));
    const helpdesk = assembleHelpdesk({ llm, report: () => {} });
    await helpdesk.invoke(userTurn("hi"));

    const [{ messages }] = llm.calls;
    assert.equal(messages[0].type, "system");
    assert.match(messages[0].text, /Topics on record: attendance, examination/);
  });
});

import { describe, expect, it } from "vitest";
import {
  buildJudgePrompt,
  createVerifyTool,
  judgeClientFromChat,
  judgeClientFromVercel,
  parseJudgeReply,
  parseVerifyInput,
  toJsonSafe,
} from "../src/adapter/index";
import { TribunalError } from "../src/errors";
import { regexEvaluator } from "../src/evaluators/index";
import { defineRubric } from "../src/rubric/index";
import { Tribunal } from "../src/tribunal/index";
import type { Rubric } from "../src/types";

const rubric: Rubric = defineRubric({
  id: "r",
  passThreshold: 0.5,
  criteria: [
    { id: "a", description: "criterion a", weight: 1 },
    { id: "b", description: "criterion b", weight: 1 },
  ],
});

describe("buildJudgePrompt", () => {
  it("embeds the rubric and, when present, the task prompt", () => {
    const withPrompt = buildJudgePrompt({ candidate: "answer", rubric, prompt: "the task" });
    expect(withPrompt.system).toContain("criterion a");
    expect(withPrompt.user).toContain("the task");
    expect(withPrompt.user).toContain("answer");
    const withoutPrompt = buildJudgePrompt({ candidate: "answer", rubric });
    expect(withoutPrompt.user).not.toContain("Task:");
  });
});

describe("parseJudgeReply", () => {
  it("aggregates full per-criterion scores through the rubric", () => {
    const reply = parseJudgeReply(
      'noise {"criteria":[{"criterion":"a","score":1,"passed":true},{"criterion":"b","score":0,"passed":false}],"rationale":"mixed"} trailer',
      rubric,
    );
    expect(reply.score).toBeCloseTo(0.5, 5);
    expect(reply.rationale).toBe("mixed");
    expect(reply.criteria).toHaveLength(2);
  });

  it("falls back to the top-level score when criteria are partial", () => {
    const reply = parseJudgeReply('{"score":0.8,"passed":true}', rubric);
    expect(reply.score).toBe(0.8);
    expect(reply.passed).toBe(true);
  });

  it("returns a failing reply for unparseable text", () => {
    const reply = parseJudgeReply("totally not json", rubric);
    expect(reply.passed).toBe(false);
    expect(reply.rationale).toContain("not parseable");
  });
});

describe("chat and vercel judges", () => {
  it("wrap a chat completion into a judge", async () => {
    const judge = judgeClientFromChat({
      chat: async (messages) => {
        expect(messages[0]?.role).toBe("system");
        return '{"score":0.9,"passed":true,"rationale":"good"}';
      },
    });
    const reply = await judge.judge({ candidate: "answer", rubric });
    expect(reply.passed).toBe(true);
  });

  it("wrap a Vercel generateText into a judge", async () => {
    const judge = judgeClientFromVercel({
      generateText: async ({ prompt }) => ({
        text: prompt.includes("answer") ? '{"score":0.2,"passed":false,"rationale":"weak"}' : "{}",
      }),
    });
    const reply = await judge.judge({ candidate: "answer", rubric });
    expect(reply.passed).toBe(false);
  });
});

describe("tool descriptor", () => {
  it("validates input and rejects a missing candidate", () => {
    expect(parseVerifyInput({ candidate: "x", prompt: "p", expected: "e", candidateId: "id" })).toEqual({
      candidate: "x",
      prompt: "p",
      expected: "e",
      candidateId: "id",
    });
    expect(() => parseVerifyInput({})).toThrowError(TribunalError);
    expect(() => parseVerifyInput("nope")).toThrowError(TribunalError);
  });

  it("exposes a tribunal_verify tool that returns a JSON-safe verdict", async () => {
    const tribunal = new Tribunal({
      evaluators: [regexEvaluator({ pattern: "fix", id: "rx" })],
      now: () => 1,
    });
    const tool = createVerifyTool(tribunal);
    expect(tool.name).toBe("tribunal_verify");
    const output = (await tool.handler({ candidate: "a fix", candidateId: "x" })) as { outcome: string };
    expect(output.outcome).toBe("pass");
  });

  it("toJsonSafe strips undefined and sorts keys", () => {
    expect(toJsonSafe({ b: 1, a: undefined, c: [2] })).toEqual({ b: 1, c: [2] });
  });
});

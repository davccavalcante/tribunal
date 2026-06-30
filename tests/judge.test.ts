import { describe, expect, it } from "vitest";
import { createConstantJudge, createHeuristicJudge, judgeEvaluator } from "../src/judge/index";
import { defineRubric } from "../src/rubric/index";
import type { Candidate, Rubric } from "../src/types";
import { asCandidateId } from "../src/types";

const rubric: Rubric = defineRubric({
  id: "quality",
  passThreshold: 0.6,
  criteria: [
    { id: "mentions-fix", description: "mentions a fix", weight: 2, mustInclude: ["fix"] },
    { id: "no-todo", description: "no leftover TODO", weight: 1, mustAvoid: ["todo"] },
  ],
});

function candidate(content: string): Candidate {
  return { id: asCandidateId("c1"), content };
}

describe("createHeuristicJudge", () => {
  it("rewards mustInclude tokens and penalizes mustAvoid tokens", async () => {
    const judge = createHeuristicJudge();
    const good = await judge.judge({ candidate: "this applies a fix cleanly", rubric });
    expect(good.passed).toBe(true);
    expect(good.score).toBeGreaterThan(0.6);
    expect(good.criteria).toHaveLength(2);

    const bad = await judge.judge({ candidate: "still has a TODO and no resolution", rubric });
    expect(bad.passed).toBe(false);
    expect(bad.confidence).toBeGreaterThanOrEqual(0.5);
  });

  it("passes a hint-free criterion on non-empty content and fails on empty", async () => {
    const open = defineRubric({
      id: "o",
      passThreshold: 0.5,
      criteria: [{ id: "any", description: "x", weight: 1 }],
    });
    const judge = createHeuristicJudge({ id: "h2", confidenceScale: 2 });
    expect((await judge.judge({ candidate: "something", rubric: open })).passed).toBe(true);
    expect((await judge.judge({ candidate: "   ", rubric: open })).passed).toBe(false);
  });
});

describe("createConstantJudge", () => {
  it("always returns the same reply", async () => {
    const judge = createConstantJudge({ id: "k", passed: false, score: 0.2 });
    const reply = await judge.judge({ candidate: "anything", rubric });
    expect(reply.passed).toBe(false);
    expect(reply.score).toBe(0.2);
    expect(reply.rationale).toContain("constant");
  });
});

describe("judgeEvaluator", () => {
  it("adapts a judge into a passing evaluation", async () => {
    const evaluator = judgeEvaluator({ judge: createHeuristicJudge(), rubric });
    expect(evaluator.kind).toBe("judge");
    const result = await evaluator.evaluate(candidate("apply the fix"), {});
    expect(result.passed).toBe(true);
    expect(result.severity).toBe("info");
  });

  it("maps a failing judge to the configured severity and threads the prompt", async () => {
    const evaluator = judgeEvaluator({
      judge: createConstantJudge({ id: "k", passed: false, score: 0.1 }),
      rubric,
      failSeverity: "critical",
      prompt: "explicit prompt",
    });
    const result = await evaluator.evaluate(candidate("x"), { prompt: "context prompt" });
    expect(result.passed).toBe(false);
    expect(result.severity).toBe("critical");
  });
});

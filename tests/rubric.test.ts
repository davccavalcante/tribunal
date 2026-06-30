import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { defineRubric, scoreRubric, summarizeRubric, totalWeight } from "../src/rubric/index";

const baseCriteria = [
  { id: "correct", description: "is correct", weight: 2 },
  { id: "complete", description: "is complete", weight: 1 },
];

describe("defineRubric", () => {
  it("validates and freezes a rubric", () => {
    const rubric = defineRubric({ id: "r1", criteria: baseCriteria, passThreshold: 0.7 });
    expect(rubric.id).toBe("r1");
    expect(rubric.criteria).toHaveLength(2);
    expect(totalWeight(rubric)).toBe(3);
  });

  it("rejects an empty id, no criteria, bad threshold, duplicate ids, or non-positive weights", () => {
    expect(() => defineRubric({ id: "", criteria: baseCriteria, passThreshold: 0.5 })).toThrowError(
      TribunalError,
    );
    expect(() => defineRubric({ id: "r", criteria: [], passThreshold: 0.5 })).toThrowError(TribunalError);
    expect(() => defineRubric({ id: "r", criteria: baseCriteria, passThreshold: 1.5 })).toThrowError(
      TribunalError,
    );
    expect(() =>
      defineRubric({
        id: "r",
        criteria: [
          { id: "x", description: "a", weight: 1 },
          { id: "x", description: "b", weight: 1 },
        ],
        passThreshold: 0.5,
      }),
    ).toThrowError(TribunalError);
    expect(() =>
      defineRubric({ id: "r", criteria: [{ id: "x", description: "a", weight: 0 }], passThreshold: 0.5 }),
    ).toThrowError(TribunalError);
  });
});

describe("scoreRubric", () => {
  const rubric = defineRubric({ id: "r", criteria: baseCriteria, passThreshold: 0.6 });

  it("computes a weighted overall score and pass decision", () => {
    const result = scoreRubric(rubric, { correct: 1, complete: 0 });
    expect(result.score).toBeCloseTo(2 / 3, 5);
    expect(result.passed).toBe(true);
    expect(result.criteria).toHaveLength(2);
  });

  it("treats missing scores as zero and clamps out-of-range scores", () => {
    const result = scoreRubric(rubric, { correct: 5 });
    expect(result.score).toBeCloseTo(2 / 3, 5);
    const failing = scoreRubric(rubric, {});
    expect(failing.score).toBe(0);
    expect(failing.passed).toBe(false);
  });
});

describe("summarizeRubric", () => {
  it("renders one line per criterion", () => {
    const rubric = defineRubric({ id: "r", criteria: baseCriteria, passThreshold: 0.6 });
    const summary = summarizeRubric(rubric);
    expect(summary).toContain("[correct]");
    expect(summary.split("\n")).toHaveLength(2);
  });
});

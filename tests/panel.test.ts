import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { createConstantJudge } from "../src/judge/index";
import { deliberatePanel, quorumNeeded } from "../src/panel/index";
import { defineRubric } from "../src/rubric/index";
import type { Candidate, PanelConfig, Rubric } from "../src/types";
import { asCandidateId } from "../src/types";

const rubric: Rubric = defineRubric({
  id: "r",
  passThreshold: 0.5,
  criteria: [{ id: "a", description: "a", weight: 1 }],
});

function candidate(): Candidate {
  return { id: asCandidateId("c1"), content: "anything" };
}

describe("quorumNeeded", () => {
  it("computes thresholds for each quorum kind", () => {
    expect(quorumNeeded("any", 3)).toBe(1);
    expect(quorumNeeded("unanimous", 3)).toBe(3);
    expect(quorumNeeded("majority", 3)).toBe(2);
    expect(quorumNeeded("majority", 4)).toBe(3);
    expect(quorumNeeded({ atLeast: 2 }, 5)).toBe(2);
    expect(quorumNeeded({ atLeast: 9 }, 3)).toBe(3);
    expect(quorumNeeded("majority", 0)).toBe(0);
  });

  it("rejects a non-positive atLeast", () => {
    expect(() => quorumNeeded({ atLeast: 0 }, 3)).toThrowError(TribunalError);
  });
});

describe("deliberatePanel", () => {
  it("passes when the quorum is met and reports agreement", async () => {
    const panel: PanelConfig = {
      rubric,
      quorum: "majority",
      judges: [
        createConstantJudge({ id: "j1", passed: true, score: 0.9 }),
        createConstantJudge({ id: "j2", passed: true, score: 0.7 }),
        createConstantJudge({ id: "j3", passed: false, score: 0.2 }),
      ],
    };
    const result = await deliberatePanel(candidate(), panel);
    expect(result.passes).toBe(2);
    expect(result.needed).toBe(2);
    expect(result.passed).toBe(true);
    expect(result.meanScore).toBeCloseTo(0.6, 5);
    expect(result.agreement).toBeCloseTo(2 / 3, 5);
  });

  it("fails when unanimous is required and one judge dissents", async () => {
    const panel: PanelConfig = {
      rubric,
      quorum: "unanimous",
      judges: [
        createConstantJudge({ id: "j1", passed: true, score: 0.9 }),
        createConstantJudge({ id: "j2", passed: false, score: 0.2 }),
      ],
    };
    const result = await deliberatePanel(candidate(), panel);
    expect(result.passed).toBe(false);
  });

  it("defaults to majority and rejects an empty panel", async () => {
    const result = await deliberatePanel(candidate(), {
      rubric,
      judges: [createConstantJudge({ id: "j1", passed: true, score: 1 })],
    });
    expect(result.needed).toBe(1);
    await expect(deliberatePanel(candidate(), { rubric, judges: [] })).rejects.toThrowError(TribunalError);
  });
});

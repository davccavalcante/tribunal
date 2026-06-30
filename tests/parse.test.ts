import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { parseCandidate, parseCase, parseRubric } from "../src/parse";

describe("parseCandidate", () => {
  it("parses a candidate with optional latency", () => {
    const candidate = parseCandidate({ id: "c1", content: "hello", latencyMs: 12 }, 0);
    expect(candidate.id).toBe("c1");
    expect(candidate.latencyMs).toBe(12);
  });

  it("rejects bad candidates", () => {
    expect(() => parseCandidate(null, 0)).toThrowError(TribunalError);
    expect(() => parseCandidate({ content: "x" }, 0)).toThrowError(TribunalError);
    expect(() => parseCandidate({ id: "c", content: 5 }, 0)).toThrowError(TribunalError);
  });
});

describe("parseCase", () => {
  it("parses a complete case", () => {
    const parsed = parseCase({
      id: "case-1",
      prompt: "do it",
      expected: "done",
      candidates: [{ id: "a", content: "x" }],
    });
    expect(parsed.id).toBe("case-1");
    expect(parsed.prompt).toBe("do it");
    expect(parsed.expected).toBe("done");
    expect(parsed.candidates).toHaveLength(1);
  });

  it("rejects a missing id or empty candidates", () => {
    expect(() => parseCase({ candidates: [{ id: "a", content: "x" }] })).toThrowError(TribunalError);
    expect(() => parseCase({ id: "c", candidates: [] })).toThrowError(TribunalError);
    expect(() => parseCase("nope")).toThrowError(TribunalError);
  });
});

describe("parseRubric", () => {
  it("parses and validates a rubric", () => {
    const rubric = parseRubric({
      id: "r",
      passThreshold: 0.5,
      criteria: [{ id: "a", description: "a", weight: 1 }],
    });
    expect(rubric.criteria).toHaveLength(1);
  });

  it("rejects malformed rubric input", () => {
    expect(() => parseRubric({ id: 1, criteria: [], passThreshold: 0.5 })).toThrowError(TribunalError);
    expect(() => parseRubric({ id: "r", criteria: "x", passThreshold: 0.5 })).toThrowError(TribunalError);
    expect(() => parseRubric({ id: "r", criteria: [], passThreshold: "x" })).toThrowError(TribunalError);
  });
});

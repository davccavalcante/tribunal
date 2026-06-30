import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { governedSynthesis } from "../src/synthesis/index";
import type { Candidate, Verdict, VerdictOutcome } from "../src/types";
import { asCandidateId, asCaseId, asVerdictId } from "../src/types";

const caseId = asCaseId("case-1");

function candidate(id: string, content: string): Candidate {
  return { id: asCandidateId(id), content };
}

function verdict(
  candidateId: string,
  outcome: VerdictOutcome,
  score: number,
  severity: Verdict["severity"] = "info",
): Verdict {
  return {
    id: asVerdictId(`v-${candidateId}`),
    case: caseId,
    candidate: asCandidateId(candidateId),
    outcome,
    severity,
    score,
    findings: [],
    provenance: { evaluators: [], judges: [], contributors: 0 },
    policy: { failAtOrAbove: "major" },
    issuedAt: 1,
  };
}

const candidates = [candidate("a", "alpha"), candidate("b", "bravo"), candidate("c", "charlie")];

describe("governedSynthesis", () => {
  it("chooses the best passing candidate by default", () => {
    const verdicts = [verdict("a", "pass", 0.7), verdict("b", "pass", 0.9), verdict("c", "fail", 0.2)];
    const result = governedSynthesis(candidates, verdicts);
    expect(result.strategy).toBe("best-passing");
    expect(result.chosen).toBe("b");
    expect(result.content).toBe("bravo");
    expect(result.outcome).toBe("pass");
    expect(result.considered).toHaveLength(3);
  });

  it("reports fail when none pass and a failure exists", () => {
    const verdicts = [verdict("a", "fail", 0.2), verdict("b", "fail", 0.3), verdict("c", "inconclusive", 0)];
    const result = governedSynthesis(candidates, verdicts);
    expect(result.chosen).toBeNull();
    expect(result.outcome).toBe("fail");
  });

  it("picks the highest score regardless of outcome", () => {
    const verdicts = [verdict("a", "fail", 0.95), verdict("b", "pass", 0.6), verdict("c", "pass", 0.5)];
    const result = governedSynthesis(candidates, verdicts, { strategy: "highest-score" });
    expect(result.chosen).toBe("a");
    expect(result.outcome).toBe("fail");
  });

  it("requires unanimous passes for the unanimous-pass strategy", () => {
    const allPass = [verdict("a", "pass", 0.7), verdict("b", "pass", 0.8), verdict("c", "pass", 0.9)];
    const ok = governedSynthesis(candidates, allPass, { strategy: "unanimous-pass" });
    expect(ok.outcome).toBe("pass");
    expect(ok.chosen).toBe("c");
    const mixed = governedSynthesis(
      candidates,
      [verdict("a", "pass", 0.7), verdict("b", "fail", 0.1), verdict("c", "pass", 0.9)],
      {
        strategy: "unanimous-pass",
      },
    );
    expect(mixed.outcome).toBe("fail");
    expect(mixed.chosen).toBeNull();
  });

  it("breaks score ties by lower severity", () => {
    const verdicts = [
      verdict("a", "pass", 0.8, "minor"),
      verdict("b", "pass", 0.8, "info"),
      verdict("c", "fail", 0.1),
    ];
    const result = governedSynthesis(candidates, verdicts);
    expect(result.chosen).toBe("b");
  });

  it("throws on empty candidates or a missing verdict", () => {
    expect(() => governedSynthesis([], [])).toThrowError(TribunalError);
    expect(() => governedSynthesis(candidates, [verdict("a", "pass", 0.7)])).toThrowError(TribunalError);
  });
});

import { describe, expect, it } from "vitest";
import type { Candidate, Evaluation, PanelResult } from "../src/types";
import { asCandidateId, asCaseId, asEvaluatorId, asJudgeId } from "../src/types";
import { buildVerdict, DEFAULT_POLICY, renderVerdict, verdictLine } from "../src/verdict/index";

const candidate: Candidate = { id: asCandidateId("cand-1"), content: "answer" };
const caseId = asCaseId("case-1");

function evaluation(passed: boolean, severity: Evaluation["severity"], score: number): Evaluation {
  return {
    evaluator: asEvaluatorId(`e-${severity}`),
    kind: "regex",
    passed,
    score,
    severity: passed ? "info" : severity,
    reason: passed ? "ok" : "nope",
  };
}

describe("buildVerdict", () => {
  it("is inconclusive with no findings", () => {
    const verdict = buildVerdict({ caseId, candidate, evaluations: [], issuedAt: 1000 });
    expect(verdict.outcome).toBe("inconclusive");
    expect(verdict.policy).toBe(DEFAULT_POLICY);
  });

  it("passes when all findings are below the fail threshold", () => {
    const verdict = buildVerdict({
      caseId,
      candidate,
      evaluations: [evaluation(true, "info", 1), evaluation(false, "minor", 0.4)],
      issuedAt: 1000,
      policy: { failAtOrAbove: "major" },
    });
    expect(verdict.outcome).toBe("pass");
    expect(verdict.severity).toBe("minor");
  });

  it("fails on a finding at or above the threshold", () => {
    const verdict = buildVerdict({
      caseId,
      candidate,
      evaluations: [evaluation(false, "critical", 0)],
      issuedAt: 1000,
      policy: { failAtOrAbove: "major" },
    });
    expect(verdict.outcome).toBe("fail");
    expect(verdict.severity).toBe("critical");
  });

  it("fails on a low aggregate score under minScore", () => {
    const verdict = buildVerdict({
      caseId,
      candidate,
      evaluations: [evaluation(true, "info", 0.3)],
      issuedAt: 1000,
      policy: { failAtOrAbove: "blocker", minScore: 0.5 },
    });
    expect(verdict.outcome).toBe("fail");
  });

  it("folds in a panel result and records provenance", () => {
    const panel: PanelResult = {
      votes: [
        { judge: asJudgeId("j1"), reply: { score: 0.9, passed: true, rationale: "ok" }, passed: true },
        { judge: asJudgeId("j2"), reply: { score: 0.8, passed: true, rationale: "ok" }, passed: true },
      ],
      passes: 2,
      needed: 2,
      passed: true,
      meanScore: 0.85,
      agreement: 1,
    };
    const verdict = buildVerdict({
      caseId,
      candidate,
      evaluations: [evaluation(true, "info", 0.9)],
      issuedAt: 1000,
      panel,
    });
    expect(verdict.panel).toBe(panel);
    expect(verdict.provenance.judges).toHaveLength(2);
    expect(verdict.provenance.contributors).toBe(3);
    expect(verdict.findings.some((f) => f.kind === "panel")).toBe(true);
  });
});

describe("rendering", () => {
  it("produces a one-line summary", () => {
    const verdict = buildVerdict({
      caseId,
      candidate,
      evaluations: [evaluation(true, "info", 1)],
      issuedAt: 1,
    });
    expect(verdictLine(verdict)).toContain("PASS");
  });

  it("renders a multi-line view including the minScore policy line", () => {
    const verdict = buildVerdict({
      caseId,
      candidate,
      evaluations: [evaluation(false, "major", 0.1)],
      issuedAt: 1,
      policy: { failAtOrAbove: "major", minScore: 0.5 },
    });
    const text = renderVerdict(verdict);
    expect(text).toContain("min score 0.5");
    expect(text).toContain("findings:");
  });
});

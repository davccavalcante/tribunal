import { describe, expect, it } from "vitest";
import { verifyChain } from "../src/audit/index";
import { TribunalError } from "../src/errors";
import { exactMatchEvaluator, regexEvaluator } from "../src/evaluators/index";
import { createConstantJudge, createHeuristicJudge } from "../src/judge/index";
import { defineRubric } from "../src/rubric/index";
import { generateSigningKeyPair } from "../src/signing/index";
import { Tribunal } from "../src/tribunal/index";
import type { Candidate, PanelConfig, Rubric, VerificationCase } from "../src/types";
import { asCandidateId, asCaseId } from "../src/types";

const fixedClock = () => 12345;

const rubric: Rubric = defineRubric({
  id: "r",
  passThreshold: 0.5,
  criteria: [{ id: "fix", description: "mentions fix", weight: 1, mustInclude: ["fix"] }],
});

function candidate(id: string, content: string): Candidate {
  return { id: asCandidateId(id), content };
}

describe("Tribunal.tryCandidate", () => {
  it("verifies with deterministic evaluators and an injected clock", async () => {
    const tribunal = new Tribunal({
      evaluators: [regexEvaluator({ pattern: "fix", id: "rx" })],
      now: fixedClock,
    });
    const verdict = await tribunal.tryCandidate(candidate("c1", "applied a fix"));
    expect(verdict.outcome).toBe("pass");
    expect(verdict.issuedAt).toBe(12345);
    expect(verdict.case).toBe("case:c1");
  });

  it("verifies with a panel only", async () => {
    const panel: PanelConfig = { rubric, judges: [createHeuristicJudge({ id: "j1" })] };
    const tribunal = new Tribunal({ panel, now: fixedClock });
    expect(tribunal.hasPanel).toBe(true);
    const pass = await tribunal.tryCandidate(candidate("c1", "here is the fix"));
    expect(pass.outcome).toBe("pass");
    expect(pass.panel?.passed).toBe(true);
  });

  it("applies a per-call policy and threads policy.quorum into the panel", async () => {
    const panel: PanelConfig = {
      rubric,
      judges: [
        createConstantJudge({ id: "j1", passed: true, score: 0.9 }),
        createConstantJudge({ id: "j2", passed: false, score: 0.2 }),
      ],
    };
    const tribunal = new Tribunal({ panel, now: fixedClock });
    const verdict = await tribunal.tryCandidate(
      candidate("c1", "x"),
      {},
      { policy: { failAtOrAbove: "major", quorum: "unanimous" } },
    );
    expect(verdict.panel?.needed).toBe(2);
    expect(verdict.outcome).toBe("fail");
  });

  it("throws when neither an evaluator nor a panel is configured", async () => {
    const tribunal = new Tribunal({ now: fixedClock });
    await expect(tribunal.tryCandidate(candidate("c1", "x"))).rejects.toThrowError(TribunalError);
  });

  it("rejects duplicate evaluator ids", () => {
    const tribunal = new Tribunal({ now: fixedClock });
    tribunal.addEvaluator(regexEvaluator({ pattern: "a", id: "dup" }));
    expect(() => tribunal.addEvaluator(regexEvaluator({ pattern: "b", id: "dup" }))).toThrowError(
      TribunalError,
    );
    expect(tribunal.evaluatorCount).toBe(1);
  });
});

describe("Tribunal.tryCase", () => {
  it("judges each candidate and synthesizes a final answer", async () => {
    const tribunal = new Tribunal({
      evaluators: [exactMatchEvaluator({ id: "exact" })],
      now: fixedClock,
    });
    const verificationCase: VerificationCase = {
      id: asCaseId("case-1"),
      expected: "the fix",
      candidates: [candidate("a", "the fix"), candidate("b", "wrong")],
    };
    const { verdicts, synthesis } = await tribunal.tryCase(verificationCase);
    expect(verdicts).toHaveLength(2);
    expect(synthesis.chosen).toBe("a");
    expect(synthesis.outcome).toBe("pass");
  });

  it("rejects an empty case", async () => {
    const tribunal = new Tribunal({ evaluators: [exactMatchEvaluator({ expected: "x" })], now: fixedClock });
    await expect(tribunal.tryCase({ id: asCaseId("c"), candidates: [] })).rejects.toThrowError(TribunalError);
  });
});

describe("Tribunal.sealedVerdict and snapshot", () => {
  it("signs and seals a verdict into a verifiable chain", async () => {
    const tribunal = new Tribunal({
      evaluators: [regexEvaluator({ pattern: "fix", id: "rx" })],
      now: fixedClock,
    });
    const keyPair = await generateSigningKeyPair();
    const sealed = await tribunal.sealedVerdict(candidate("c1", "a fix"), keyPair);
    expect(sealed.signed.signedAt).toBe(12345);
    expect(sealed.entry.payloadType).toBe("signed-verdict");
    expect((await verifyChain(sealed.chain.toArray())).valid).toBe(true);
  });

  it("describes its configuration in a snapshot", () => {
    const panel: PanelConfig = { rubric, judges: [createHeuristicJudge({ id: "j1" })] };
    const tribunal = new Tribunal({
      evaluators: [regexEvaluator({ pattern: "a", id: "rx" })],
      panel,
      now: fixedClock,
    });
    const snapshot = tribunal.snapshot();
    expect(snapshot.version).toBe(1);
    expect(snapshot.evaluators).toEqual([{ id: "rx", kind: "regex" }]);
    expect(snapshot.judges).toEqual(["j1"]);
  });
});

import { describe, expect, it } from "vitest";
import { AuditChain, GENESIS_HASH, sealVerdict, verifyChain } from "../src/audit/index";
import { generateSigningKeyPair, signVerdict } from "../src/signing/index";
import type { AuditEntry, Candidate, Evaluation, Verdict } from "../src/types";
import { asCandidateId, asCaseId, asEvaluatorId } from "../src/types";
import { buildVerdict } from "../src/verdict/index";

const candidate: Candidate = { id: asCandidateId("c1"), content: "answer" };

function sampleVerdict(): Verdict {
  const evaluation: Evaluation = {
    evaluator: asEvaluatorId("e1"),
    kind: "regex",
    passed: true,
    score: 1,
    severity: "info",
    reason: "ok",
  };
  return buildVerdict({ caseId: asCaseId("case-1"), candidate, evaluations: [evaluation], issuedAt: 1 });
}

describe("AuditChain", () => {
  it("links entries with the genesis hash and a growing chain", async () => {
    const chain = new AuditChain();
    expect(chain.length).toBe(0);
    expect(chain.head).toBeUndefined();
    const first = await chain.append("note", { n: 1 }, 100);
    expect(first.prevHash).toBe(GENESIS_HASH);
    const second = await chain.append("note", { n: 2 }, 200);
    expect(second.prevHash).toBe(first.hash);
    expect(chain.length).toBe(2);
  });

  it("seals a signed verdict and verifies the whole chain", async () => {
    const keyPair = await generateSigningKeyPair();
    const signed = await signVerdict(sampleVerdict(), keyPair, { signedAt: 500 });
    const chain = new AuditChain();
    const entry = await sealVerdict(chain, signed);
    expect(entry.payloadType).toBe("signed-verdict");
    expect(entry.timestamp).toBe(500);
    const result = await verifyChain(chain.toArray());
    expect(result.valid).toBe(true);
    expect(result.length).toBe(1);
  });

  it("verifies an empty chain as valid", async () => {
    expect((await verifyChain([])).valid).toBe(true);
  });
});

describe("verifyChain tamper detection", () => {
  it("detects a mutated payload", async () => {
    const chain = new AuditChain();
    await chain.append("note", { n: 1 }, 1);
    await chain.append("note", { n: 2 }, 2);
    const entries = chain.toArray().map((entry) => ({ ...entry }));
    entries[0] = { ...entries[0], payload: { n: 999 } } as AuditEntry;
    const result = await verifyChain(entries);
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(0);
    expect(result.reason).toBe("hash mismatch");
  });

  it("detects an index mismatch and a prevHash mismatch", async () => {
    const chain = new AuditChain();
    await chain.append("note", { n: 1 }, 1);
    const [entry] = chain.toArray();
    const wrongIndex = await verifyChain([{ ...entry, index: 5 } as AuditEntry]);
    expect(wrongIndex.reason).toBe("index mismatch");
    const wrongPrev = await verifyChain([{ ...entry, prevHash: "ff".repeat(32) } as AuditEntry]);
    expect(wrongPrev.reason).toBe("prevHash mismatch");
  });
});

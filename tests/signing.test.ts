import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { generateSigningKeyPair, signVerdict, verifyVerdictSignature } from "../src/signing/index";
import type { Candidate, Evaluation, SignedVerdict, Verdict } from "../src/types";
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
  return buildVerdict({ caseId: asCaseId("case-1"), candidate, evaluations: [evaluation], issuedAt: 1000 });
}

describe("Ed25519 signing", () => {
  it("generates an exportable Ed25519 key pair", async () => {
    const keyPair = await generateSigningKeyPair();
    expect(keyPair.publicKey.kty).toBe("OKP");
    expect(keyPair.publicKey.crv).toBe("Ed25519");
    expect(typeof keyPair.privateKey.d).toBe("string");
  });

  it("signs a verdict and verifies it with the embedded and supplied key", async () => {
    const keyPair = await generateSigningKeyPair();
    const signed = await signVerdict(sampleVerdict(), keyPair, { signedAt: 2000 });
    expect(signed.algorithm).toBe("Ed25519");
    expect(signed.signedAt).toBe(2000);
    expect(await verifyVerdictSignature(signed)).toBe(true);
    expect(await verifyVerdictSignature(signed, keyPair.publicKey)).toBe(true);
  });

  it("rejects a verdict signed by a different key", async () => {
    const signed = await signVerdict(sampleVerdict(), await generateSigningKeyPair());
    const other = await generateSigningKeyPair();
    expect(await verifyVerdictSignature(signed, other.publicKey)).toBe(false);
  });

  it("rejects a tampered verdict", async () => {
    const keyPair = await generateSigningKeyPair();
    const signed = await signVerdict(sampleVerdict(), keyPair);
    const tampered: SignedVerdict = { ...signed, verdict: { ...signed.verdict, outcome: "fail" } };
    expect(await verifyVerdictSignature(tampered)).toBe(false);
  });

  it("throws on an unsupported algorithm", async () => {
    const keyPair = await generateSigningKeyPair();
    const signed = await signVerdict(sampleVerdict(), keyPair);
    const wrong = { ...signed, algorithm: "RSA" } as unknown as SignedVerdict;
    await expect(verifyVerdictSignature(wrong)).rejects.toThrowError(TribunalError);
  });
});

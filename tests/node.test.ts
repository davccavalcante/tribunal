import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditChain, sealVerdict } from "../src/audit/index";
import { TribunalError } from "../src/errors";
import {
  loadCase,
  loadChain,
  loadKeyPair,
  loadRubric,
  loadVerdict,
  readJsonFile,
  writeJsonFile,
} from "../src/node/index";
import { generateSigningKeyPair, signVerdict } from "../src/signing/index";
import type { Candidate, Evaluation, Verdict } from "../src/types";
import { asCandidateId, asCaseId, asEvaluatorId } from "../src/types";
import { buildVerdict } from "../src/verdict/index";

let dir: string;
const path = (name: string) => join(dir, name);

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

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "tribunal-node-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("readJsonFile and writeJsonFile", () => {
  it("round-trips JSON", () => {
    writeJsonFile(path("x.json"), { a: 1 });
    expect(readJsonFile(path("x.json"))).toEqual({ a: 1 });
  });

  it("raises on a missing file and on invalid JSON", () => {
    expect(() => readJsonFile(path("missing.json"))).toThrowError(TribunalError);
    writeFileSync(path("broken.json"), "{ not valid json", "utf8");
    expect(() => readJsonFile(path("broken.json"))).toThrowError(TribunalError);
  });
});

describe("loaders", () => {
  it("loads a case and a rubric", () => {
    writeJsonFile(path("case.json"), { id: "c", candidates: [{ id: "a", content: "x" }] });
    expect(loadCase(path("case.json")).id).toBe("c");
    writeJsonFile(path("rubric.json"), {
      id: "r",
      passThreshold: 0.5,
      criteria: [{ id: "a", description: "a", weight: 1 }],
    });
    expect(loadRubric(path("rubric.json")).criteria).toHaveLength(1);
  });

  it("loads a key pair and rejects an incomplete one", async () => {
    const keyPair = await generateSigningKeyPair();
    writeJsonFile(path("keys.json"), keyPair);
    expect(loadKeyPair(path("keys.json")).publicKey.kty).toBe("OKP");
    writeJsonFile(path("badkeys.json"), { publicKey: {} });
    expect(() => loadKeyPair(path("badkeys.json"))).toThrowError(TribunalError);
  });

  it("loads a plain verdict and a signed-verdict envelope", async () => {
    const verdict = sampleVerdict();
    writeJsonFile(path("verdict.json"), verdict);
    expect(loadVerdict(path("verdict.json")).candidate).toBe("c1");
    const signed = await signVerdict(verdict, await generateSigningKeyPair(), { signedAt: 1 });
    writeJsonFile(path("signed.json"), signed);
    expect(loadVerdict(path("signed.json")).candidate).toBe("c1");
  });

  it("loads an audit chain and rejects a non-array", async () => {
    const chain = new AuditChain();
    await sealVerdict(
      chain,
      await signVerdict(sampleVerdict(), await generateSigningKeyPair(), { signedAt: 1 }),
    );
    writeJsonFile(path("chain.json"), chain.toArray());
    expect(loadChain(path("chain.json"))).toHaveLength(1);
    writeJsonFile(path("notchain.json"), { not: "an array" });
    expect(() => loadChain(path("notchain.json"))).toThrowError(TribunalError);
  });
});

import { describe, expect, it } from "vitest";
import { AuditChain, sealVerdict } from "../src/audit/index";
import { CLI_VERSION, type CommandIO, run } from "../src/cli/commands";
import { generateSigningKeyPair, signVerdict } from "../src/signing/index";
import type { Candidate, Evaluation, Verdict } from "../src/types";
import { asCandidateId, asCaseId, asEvaluatorId } from "../src/types";
import { buildVerdict } from "../src/verdict/index";

interface Captured {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  readonly written: Map<string, unknown>;
}

async function runCli(
  argv: readonly string[],
  files: Readonly<Record<string, unknown>> = {},
  texts: Readonly<Record<string, string>> = {},
): Promise<Captured> {
  const out: string[] = [];
  const err: string[] = [];
  const written = new Map<string, unknown>();
  const io: CommandIO = {
    argv,
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    readText: (path) => {
      const value = texts[path];
      if (value === undefined) {
        throw new Error(`no text file ${path}`);
      }
      return value;
    },
    readJson: (path) => {
      if (!Object.hasOwn(files, path)) {
        throw new Error(`no json file ${path}`);
      }
      return files[path];
    },
    writeJson: (path, value) => {
      written.set(path, value);
    },
  };
  const code = await run(io);
  return { code, out: out.join("\n"), err: err.join("\n"), written };
}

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

const rubricFile = {
  id: "r",
  passThreshold: 0.5,
  criteria: [{ id: "fix", description: "mentions fix", weight: 1, mustInclude: ["fix"] }],
};

describe("cli help and version", () => {
  it("prints help with no args or --help and the version with --version", async () => {
    expect((await runCli([])).out).toContain("tribunal");
    expect((await runCli(["--help"])).out).toContain("Usage:");
    expect((await runCli(["--version"])).out).toBe(CLI_VERSION);
  });

  it("returns 2 for an unknown command", async () => {
    const result = await runCli(["frobnicate"]);
    expect(result.code).toBe(2);
    expect(result.err).toContain("unknown command");
  });
});

describe("cli keygen", () => {
  it("prints a key pair to stdout", async () => {
    const result = await runCli(["keygen"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("OKP");
  });

  it("writes a key pair to a file with --out", async () => {
    const result = await runCli(["keygen", "--out", "keys.json"]);
    expect(result.code).toBe(0);
    expect(result.written.has("keys.json")).toBe(true);
  });
});

describe("cli verify", () => {
  const caseFile = { id: "case-1", candidates: [{ id: "a", content: "the fix is here" }] };

  it("passes a good case (exit 0)", async () => {
    const result = await runCli(["verify", "case.json", "--rubric", "rubric.json"], {
      "case.json": caseFile,
      "rubric.json": rubricFile,
    });
    expect(result.code).toBe(0);
    expect(result.out).toContain("PASS");
    expect(result.out).toContain("synthesis");
  });

  it("fails a bad case (exit 10)", async () => {
    const result = await runCli(["verify", "case.json", "--rubric", "rubric.json"], {
      "case.json": { id: "case-1", candidates: [{ id: "a", content: "nothing useful" }] },
      "rubric.json": rubricFile,
    });
    expect(result.code).toBe(10);
  });

  it("returns 2 without a rubric and on an invalid quorum", async () => {
    expect((await runCli(["verify", "case.json"], { "case.json": caseFile })).code).toBe(2);
    const bad = await runCli(["verify", "case.json", "--rubric", "rubric.json", "--quorum", "bogus"], {
      "case.json": caseFile,
      "rubric.json": rubricFile,
    });
    expect(bad.code).toBe(2);
  });
});

describe("cli judge", () => {
  it("passes and fails a candidate against a rubric", async () => {
    const pass = await runCli(
      ["judge", "cand.txt", "--rubric", "rubric.json"],
      { "rubric.json": rubricFile },
      { "cand.txt": "apply the fix" },
    );
    expect(pass.code).toBe(0);
    expect(pass.out).toContain("PASS");
    const fail = await runCli(
      ["judge", "cand.txt", "--rubric", "rubric.json"],
      { "rubric.json": rubricFile },
      { "cand.txt": "no useful content" },
    );
    expect(fail.code).toBe(10);
  });

  it("returns 2 without a rubric", async () => {
    expect((await runCli(["judge", "cand.txt"], {}, { "cand.txt": "x" })).code).toBe(2);
  });
});

describe("cli audit-verify", () => {
  it("accepts an intact chain and rejects a tampered one", async () => {
    const keyPair = await generateSigningKeyPair();
    const chain = new AuditChain();
    await sealVerdict(chain, await signVerdict(sampleVerdict(), keyPair, { signedAt: 1 }));
    const entries = chain.toArray();
    expect((await runCli(["audit-verify", "chain.json"], { "chain.json": entries })).code).toBe(0);
    const tampered = entries.map((entry) => ({ ...entry, payload: { tampered: true } }));
    expect((await runCli(["audit-verify", "chain.json"], { "chain.json": tampered })).code).toBe(20);
    expect((await runCli(["audit-verify", "chain.json"], { "chain.json": { not: "array" } })).code).toBe(2);
  });
});

describe("cli verdict", () => {
  it("renders a plain verdict", async () => {
    const result = await runCli(["verdict", "v.json"], { "v.json": sampleVerdict() });
    expect(result.code).toBe(0);
    expect(result.out).toContain("Verdict");
  });

  it("verifies a signed verdict and flags a tampered one", async () => {
    const keyPair = await generateSigningKeyPair();
    const signed = await signVerdict(sampleVerdict(), keyPair, { signedAt: 1 });
    const ok = await runCli(["verdict", "v.json"], { "v.json": signed });
    expect(ok.code).toBe(0);
    expect(ok.out).toContain("valid");
    const tampered = { ...signed, verdict: { ...signed.verdict, outcome: "fail" } };
    const bad = await runCli(["verdict", "v.json"], { "v.json": tampered });
    expect(bad.code).toBe(21);
  });
});

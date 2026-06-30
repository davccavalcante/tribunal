// Distribution smoke test. Exercises the compiled ESM and CJS artifacts, several subpath exports, a real
// verification end to end, a model-as-judge panel, Ed25519 signing, the tamper-evident audit chain, the
// verify tool, and the compiled CLI spawned as a single Node process (never a wrapper, whose signal forwarding
// would mask exit codes). Run after `pnpm run build`. Every check throws on failure so the script exits non-zero.

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function assert(condition, message) {
  if (!condition) {
    throw new Error(`smoke:dist assertion failed: ${message}`);
  }
}

// --- ESM imports from the built dist via the package self-reference (resolves through exports) ---
const {
  Tribunal,
  regexEvaluator,
  exactMatchEvaluator,
  createHeuristicJudge,
  defineRubric,
  asCandidateId,
  asCaseId,
} = await import("@takk/tribunal");
const { generateSigningKeyPair, verifyVerdictSignature } = await import("@takk/tribunal/signing");
const { verifyChain } = await import("@takk/tribunal/audit");
const { createVerifyTool } = await import("@takk/tribunal/adapter");
const edge = await import("@takk/tribunal/edge");

assert(typeof Tribunal === "function", "Tribunal is exported from the barrel");
assert(typeof regexEvaluator === "function", "regexEvaluator is exported");
assert(typeof edge.Tribunal === "function", "edge barrel re-exports Tribunal");

const rubric = defineRubric({
  id: "quality",
  passThreshold: 0.5,
  criteria: [{ id: "fix", description: "mentions a fix", weight: 1, mustInclude: ["fix"] }],
});

const clock = () => 1717171717000;
const tribunal = new Tribunal({
  evaluators: [regexEvaluator({ pattern: "fix", id: "rx" }), exactMatchEvaluator({ id: "exact" })],
  panel: {
    rubric,
    judges: [
      createHeuristicJudge({ id: "v1" }),
      createHeuristicJudge({ id: "v2" }),
      createHeuristicJudge({ id: "v3" }),
    ],
  },
  now: clock,
});

// --- a passing verification with a panel and provenance ---
const verdict = await tribunal.tryCandidate(
  { id: asCandidateId("c1"), content: "the fix is applied" },
  { expected: "the fix is applied" },
);
assert(verdict.outcome === "pass", "a good candidate passes");
assert(verdict.issuedAt === 1717171717000, "the injected clock is honored");
assert(verdict.panel && verdict.panel.passed === true, "the panel passed");
assert(verdict.provenance.contributors >= 4, "provenance covers evaluators and judges");

// --- a multi-candidate case with governed synthesis ---
const caseResult = await tribunal.tryCase({
  id: asCaseId("case-1"),
  expected: "the fix is applied",
  candidates: [
    { id: asCandidateId("a"), content: "the fix is applied" },
    { id: asCandidateId("b"), content: "no change made" },
  ],
});
assert(caseResult.verdicts.length === 2, "every candidate is judged");
assert(caseResult.synthesis.chosen === "a", "synthesis chooses the passing candidate");

// --- Ed25519 sign + seal + verify ---
const keyPair = await generateSigningKeyPair();
const sealed = await tribunal.sealedVerdict({ id: asCandidateId("c2"), content: "a fix" }, keyPair, {
  expected: "a fix",
});
assert(await verifyVerdictSignature(sealed.signed), "the signed verdict verifies");
assert((await verifyChain(sealed.chain.toArray())).valid === true, "the sealed chain verifies");

// --- tamper detection ---
const tampered = sealed.chain.toArray().map((entry) => ({ ...entry, payload: { tampered: true } }));
assert((await verifyChain(tampered)).valid === false, "a tampered chain fails verification");

// --- the verify tool runs Tribunal from raw input ---
const tool = createVerifyTool(tribunal);
assert(tool.name === "tribunal_verify", "the tool is named tribunal_verify");
const toolResult = await tool.handler({ candidate: "the fix is applied", expected: "the fix is applied" });
assert(toolResult.outcome === "pass", "the verify tool returns a passing verdict");

// --- CJS require path ---
const cjs = require("@takk/tribunal");
assert(typeof cjs.Tribunal === "function", "CJS require exposes Tribunal");

// --- compiled CLI spawned as a single Node process ---
const help = execFileSync(process.execPath, ["dist/cli/index.js", "--help"], { encoding: "utf8" });
assert(help.includes("tribunal"), "CLI --help mentions the binary name");
const version = execFileSync(process.execPath, ["dist/cli/index.js", "--version"], {
  encoding: "utf8",
}).trim();
assert(version === "1.0.0", "CLI --version prints 1.0.0");

console.log("smoke:dist OK");

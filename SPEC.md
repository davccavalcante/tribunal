# @takk/tribunal - Technical Specification

Status: **stable (1.0.0)**. This document is the binding contract for the public surface, the verification and
synthesis semantics, and the SemVer policy of `@takk/tribunal`. Where the README persuades, this specifies.

Display name **Tribunal** in prose; the lowercase `tribunal` is only a token (the package id, the binary, the
repository, a path, a keyword).

---

## 1. Purpose

Tribunal governs the verification and synthesis of Massive Intelligence (IM) outputs. Given a candidate output,
it runs configurable deterministic evaluators and an optional mixture-of-agents panel of model-as-judge
verifiers, folds their findings into a single governed verdict under a developer-defined policy, and can sign
that verdict with Ed25519 and seal it into a tamper-evident SHA-256 audit chain.

The core is verification **logic** over an injectable `JudgeClient`, so it is provider-agnostic, node-free, and
deterministically testable offline. The package has zero required runtime dependencies; the optional `@takk`
siblings are optional peer dependencies. Ed25519 signatures and SHA-256 hashing use the Web Crypto API
(`globalThis.crypto.subtle`), never `node:crypto`.

---

## 2. Public surface

### 2.1 Entry points

| Subpath | Contents |
|---|---|
| `.` | Node-free barrel re-exporting the full surface below. |
| `./tribunal` | `Tribunal` facade. |
| `./evaluators` | `latencyEvaluator`, `schemaEvaluator`, `regexEvaluator`, `exactMatchEvaluator`, `validateSchema`, `runEvaluators`, `EvaluatorRegistry`. |
| `./judge` | `createHeuristicJudge`, `createConstantJudge`, `judgeEvaluator`. |
| `./panel` | `deliberatePanel`, `quorumNeeded`. |
| `./rubric` | `defineRubric`, `scoreRubric`, `summarizeRubric`, `totalWeight`. |
| `./verdict` | `buildVerdict`, `renderVerdict`, `verdictLine`, `DEFAULT_POLICY`. |
| `./synthesis` | `governedSynthesis`. |
| `./signing` | `generateSigningKeyPair`, `signVerdict`, `verifyVerdictSignature`. |
| `./audit` | `AuditChain`, `sealVerdict`, `verifyChain`, `GENESIS_HASH`. |
| `./roles` | `ROLES`, `ROLE_DEFINITIONS`, `describeRole`, `isRole`, `composeVerifierSystem`. |
| `./adapter` | `judgeClientFromChat`, `judgeClientFromVercel`, `createVerifyTool`, `buildJudgePrompt`, `parseJudgeReply`, `parseVerifyInput`, `toJsonSafe`. |
| `./node` | `readJsonFile`, `writeJsonFile`, `loadCase`, `loadRubric`, `loadKeyPair`, `loadVerdict`, `loadChain` (the only `node:`-importing entry). |
| `./edge` | Node-free barrel, identical surface to `.`, explicit for edge runtimes. |

Every subpath ships dual ESM + CJS with type declarations for both conditions.

### 2.2 Core API

#### `class Tribunal`

```ts
new Tribunal(config?: TribunalConfig);

interface TribunalConfig {
  evaluators?: readonly Evaluator[];
  panel?: PanelConfig;
  policy?: VerdictPolicy;     // defaults to { failAtOrAbove: "major" }
  now?: () => number;         // injectable clock; defaults to Date.now
}

tribunal.addEvaluator(evaluator): this;             // rejects duplicate ids
tribunal.evaluatorCount: number;
tribunal.hasPanel: boolean;
tribunal.listEvaluators(): readonly Evaluator[];
tribunal.tryCandidate(candidate, context?, options?): Promise<Verdict>;
tribunal.tryCase(verificationCase, options?): Promise<{ verdicts: readonly Verdict[]; synthesis: SynthesisResult }>;
tribunal.sealedVerdict(candidate, keyPair, context?, options?): Promise<{ verdict; signed; entry; chain }>;
tribunal.snapshot(): TribunalSnapshot;
```

`tryCandidate` requires at least one evaluator or a configured panel, otherwise it raises `INVALID_CONFIG`.
When a policy carries a `quorum` and the panel does not, the policy quorum is threaded into the panel.

#### `interface JudgeClient`

```ts
interface JudgeClient {
  readonly id: JudgeId;
  judge(request: JudgeRequest): Promise<JudgeReply>;
}
```

The injectable model-as-judge. `createHeuristicJudge` returns a deterministic, dependency-free implementation
that scores against a rubric's `mustInclude`/`mustAvoid` hints; `createConstantJudge` returns a fixed reply.
Real judges are supplied via `judgeClientFromChat` / `judgeClientFromVercel` or a custom implementation.

#### `function defineRubric`

```ts
defineRubric(input: { id: string; criteria: readonly RubricCriterion[]; passThreshold: number }): Rubric;
```

Validates a non-empty id, at least one criterion, unique criterion ids, weights strictly greater than zero,
and a `passThreshold` in `[0, 1]`. Raises `INVALID_RUBRIC` otherwise.

### 2.3 Candidates, cases, verdicts, and synthesis

```ts
interface Candidate { id: CandidateId; content: string; producedBy?: AgentRef; latencyMs?: number; metadata?; }
interface VerificationCase { id: CaseId; candidates: readonly Candidate[]; prompt?: string; expected?: string; metadata?; }

type Severity = "info" | "low" | "minor" | "moderate" | "major" | "critical" | "blocker";
type VerdictOutcome = "pass" | "fail" | "inconclusive";

interface VerdictPolicy { failAtOrAbove: Severity; quorum?: Quorum; minScore?: number; }

interface Verdict {
  id: VerdictId; case: CaseId; candidate: CandidateId;
  outcome: VerdictOutcome; severity: Severity; score: number;
  findings: readonly Finding[]; provenance: Provenance; policy: VerdictPolicy;
  issuedAt: number; panel?: PanelResult;
}

type SynthesisStrategy = "best-passing" | "highest-score" | "unanimous-pass";
interface SynthesisResult {
  strategy: SynthesisStrategy; chosen: CandidateId | null; content: string | null;
  outcome: VerdictOutcome; rationale: string; considered: readonly SynthesisCandidateRecord[];
}
```

A verdict with no findings is `inconclusive`. Otherwise it is `fail` if any unpassed finding lands at or above
`policy.failAtOrAbove`, or if `policy.minScore` is set and the aggregate score is below it; otherwise `pass`.
The verdict's `severity` is the worst of its findings; `score` is the mean of evaluation and panel scores.

### 2.4 Error model

A single `TribunalError extends Error` carries a machine-readable `code` and an optional `details` bag. Codes:
`INVALID_CONFIG`, `INVALID_EVALUATOR`, `INVALID_CANDIDATE`, `INVALID_CASE`, `INVALID_ROLE`, `INVALID_RUBRIC`,
`INVALID_PANEL`, `INVALID_VERDICT`, `INVALID_SEVERITY`, `INVALID_SIGNATURE`, `INVALID_STATE`,
`INVALID_SNAPSHOT`, `NUMERIC`. `invariant(condition, code, message, details?)` and `isTribunalError(value)` are
exported. Callers branch on `error.code`, never on message text.

### 2.5 Audit payloads

An `AuditEntry` is `{ index, timestamp, payloadType, payload, prevHash, hash }`. `sealVerdict` appends a
`"signed-verdict"` payload. `verifyChain` returns `{ valid, length, brokenAt?, reason? }`, where `reason` is one
of `"index mismatch"`, `"prevHash mismatch"`, `"hash mismatch"`.

---

## 3. Architecture

### 3.1 Evaluators

Deterministic checks (`latency`, `schema`, `regex`, `exact-match`). Each returns an `Evaluation` with a
boolean `passed`, a `score` in `[0, 1]`, a `severity` (`"info"` when passed, else the configured fail severity),
and a reason. Synchronous except where wrapped; `runEvaluators` awaits them all.

### 3.2 Judge

Model-as-judge over the injectable `JudgeClient`. `judgeEvaluator` adapts any judge into an `Evaluator` of kind
`"judge"`, so model judgments and deterministic checks fold into the same verdict.

### 3.3 Panel

`deliberatePanel` runs every judge over a candidate concurrently and aggregates votes under a `Quorum`
(`"majority" | "unanimous" | "any" | { atLeast: n }`), reporting passes, the quorum needed, the mean score, and
the agreement fraction. An empty panel raises `INVALID_PANEL`.

### 3.4 Roles

`thinker`, `worker`, `verifier` are explicit and inspectable, with plain-string prompt scaffolds. They carry no
behavior of their own; they are the configurable framing the closed alternative hides.

### 3.5 Verdict

`buildVerdict` is the governance core (§2.3). The policy is the developer's definition of "passed".

### 3.6 Synthesis

`governedSynthesis` selects a final answer from judged candidates under a strategy, recording every candidate
considered. It never invents content; the chosen answer is always a judged candidate. Ties break by lower severity.

### 3.7 The injectable client and adapters

The core never speaks a provider API. `judgeClientFromChat` (OpenAI-compatible) and `judgeClientFromVercel`
(Vercel AI SDK shape) wrap a real model into a `JudgeClient` by building a Verifier prompt and parsing strict
JSON back into a `JudgeReply`. `createVerifyTool` exposes Tribunal as the `tribunal_verify` MCP / tool-calling
tool.

### 3.8 Signing and audit

`generateSigningKeyPair` mints an exportable Ed25519 JWK pair. `signVerdict` signs the canonical JSON of a
verdict and embeds the public key; `verifyVerdictSignature` checks it and returns `false` (never throws) on a
mismatch. `AuditChain` is an append-only SHA-256 hash chain; each entry binds to the previous hash. The seal
proves a log was not altered after sealing (integrity); the signature proves who issued a verdict (authenticity).

---

## 4. Operational SLOs

- Verification of a candidate with deterministic evaluators is synchronous CPU work and completes in microseconds
  to low milliseconds; panel latency is dominated by the injected judge.
- The core performs no I/O and no network calls. The only model calls are the injected judge's.
- Ed25519 sign/verify and SHA-256 digest are single Web Crypto operations.
- The deterministic heuristic judge, evaluators, audit chain, and synthesis are fully reproducible across runs
  and across Node 20, 22, and 24.

---

## 5. Stability promise

### 5.1 What counts as the public API

The exported names at every subpath in §2.1, their type signatures, the error codes in §2.4, the verdict and
audit JSON shapes in §2.3 and §2.5, and the CLI subcommands, flags, and exit codes in §6. Internal helpers not
re-exported from a documented subpath are not public.

### 5.2 SemVer policy

- **Patch**: bug fixes, internal refactors, dependency patches, doc changes.
- **Minor**: new optional export, new optional field, a new evaluator kind, a new synthesis strategy, a new CLI
  flag with a safe default.
- **Major**: renaming or removing an export, changing a signature, changing a verdict/audit on-disk shape, or
  removing a CLI flag or exit-code meaning.

### 5.3 Deprecation policy

A deprecated surface is marked with `@deprecated` JSDoc, a debounced runtime `console.warn`, and a `### Deprecated`
section in the changelog, and a non-deprecated alternative ships in the same release. Removal happens only in the
next major.

### 5.4 License and provenance invariants

Apache-2.0. Every release is published with `npm publish --provenance` (SLSA attestation). `pnpm-lock.yaml` is
committed. Zero required runtime dependencies is an invariant, not a goal.

---

## 6. CLI

The `tribunal` binary runs offline (the panel uses the deterministic heuristic judge).

### 6.1 `verify <case.json> --rubric <rubric.json>`

Runs a verifier panel over every candidate in the case and synthesizes a result. Flags: `--judges <n>`,
`--quorum <majority|unanimous|any|n>`, `--fail-at <severity>`, `--min-score <n>`, `--strategy <s>`.

### 6.2 `judge <candidate.txt> --rubric <rubric.json>`

Runs a single heuristic judge over a candidate file and prints the reply.

### 6.3 `keygen [--out <keypair.json>]`

Generates an Ed25519 key pair; prints it, or writes it to a file with `--out`.

### 6.4 `audit-verify <chain.json>`

Verifies a sealed audit chain.

### 6.5 `verdict <verdict.json> [--pubkey <key.json>]`

Renders a verdict and, when the file is a signed envelope, verifies its signature.

### 6.6 Exit codes

`0` ok / pass, `2` usage or input error, `10` verdict failed, `20` broken audit chain, `21` invalid signature.

---

## 7. Runtime expectations

- **Node** `>= 20.0.0` (Web Crypto Ed25519 + SHA-256 verified on 20, 22, 24).
- **Edge / browser**: the core and `./edge` are node-free and use `globalThis.crypto`. Only `./node` imports
  `node:fs` / `node:path`.
- **Module formats**: ESM and CJS, with correct types for each (`publint` and `attw --profile node16` clean).

---

## 8. Test surface

- 117 tests across 18 suites (errors, canonical, numeric, severity, roles, rubric, evaluators, judge, panel,
  verdict, synthesis, signing, audit, tribunal, adapter, parse, node, cli), green on Node 20, 22, and 24.
- Coverage thresholds 80/80/80/80 enforced; actual ~96% statements.
- A distribution smoke test exercises the compiled ESM and CJS artifacts, the subpath exports, a full
  verification with a panel, Ed25519 sign + seal + verify, tamper detection, the verify tool, and the compiled
  CLI spawned as a single Node process.
- The composition benchmark is a seeded mechanism demonstration run through the real panel.

---

## 9. Non-goals (in 1.0)

- **No built-in provider transport.** Tribunal never speaks a provider API; you inject the judge. This keeps the
  core zero-dependency and provider-agnostic.
- **No learned or calibrated judge.** The built-in judge is deterministic, not an LLM. Calibration of a real
  model-as-judge is mitigated by panels and rubrics, not promised by the library.
- **No key management.** You generate, store, and protect your signing keys; Tribunal signs and verifies only.
- **No networked or distributed audit log.** The chain is local and verifiable offline; replication is yours.
- **No runnable MCP server bin, no browser verdict playground.** Deferred to a later minor; the tool descriptor
  and node-free core make both straightforward to build on top.
- **No selective / confidence-gated verification in 1.0.** Running expensive cross-verification only when
  confidence is low is on the roadmap, not in this cut.

/**
 * Public type surface for Tribunal. Every shared interface lives here so the implementation modules can depend
 * on types without importing each other, keeping the module graph acyclic. Runtime helpers live in their own
 * modules; this file is type-only (excluded from coverage).
 */

import type { webcrypto } from "node:crypto";

/**
 * A JSON Web Key. Aliased from the platform Web Crypto type so it is exactly what `subtle.exportKey("jwk")`
 * returns and `subtle.importKey("jwk", ...)` accepts. The import is type-only and fully erased, so the runtime
 * core carries no `node:crypto` dependency.
 */
export type Jwk = webcrypto.JsonWebKey;

// --- Branded identifiers -----------------------------------------------------------------------------------

declare const brand: unique symbol;
/** An opaque, nominally-typed string. Two brands never assign to each other even though both are strings. */
export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type CandidateId = Brand<string, "CandidateId">;
export type CaseId = Brand<string, "CaseId">;
export type VerdictId = Brand<string, "VerdictId">;
export type EvaluatorId = Brand<string, "EvaluatorId">;
export type JudgeId = Brand<string, "JudgeId">;

export const asCandidateId = (value: string): CandidateId => value as CandidateId;
export const asCaseId = (value: string): CaseId => value as CaseId;
export const asVerdictId = (value: string): VerdictId => value as VerdictId;
export const asEvaluatorId = (value: string): EvaluatorId => value as EvaluatorId;
export const asJudgeId = (value: string): JudgeId => value as JudgeId;

// --- Roles and severity ------------------------------------------------------------------------------------

/** The three configurable deliberation roles, the opposite of a black box that hides them. */
export type Role = "thinker" | "worker" | "verifier";

/**
 * The seven-level verdict severity ladder, ordered from least to most serious. A passing evaluation carries
 * `"info"`; a failing one carries the configured severity of the issue it found.
 */
export type Severity = "info" | "low" | "minor" | "moderate" | "major" | "critical" | "blocker";

// --- Candidates and cases ----------------------------------------------------------------------------------

/** Where a candidate output came from, treated as a black box. */
export interface AgentRef {
  readonly provider: string;
  readonly model: string;
  readonly role?: Role;
}

/** A single model output to be judged. */
export interface Candidate {
  readonly id: CandidateId;
  readonly content: string;
  readonly producedBy?: AgentRef;
  readonly latencyMs?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** A verification case: the original task plus one or more candidate outputs to deliberate over. */
export interface VerificationCase {
  readonly id: CaseId;
  readonly candidates: readonly Candidate[];
  readonly prompt?: string;
  readonly expected?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

// --- Evaluators --------------------------------------------------------------------------------------------

export type EvaluatorKind = "latency" | "schema" | "regex" | "exact-match" | "judge";

/** Per-candidate context an evaluator may consult (the task prompt, the expected answer). */
export interface EvaluationContext {
  readonly prompt?: string;
  readonly expected?: string;
}

/** A single deterministic or model-driven check result for one candidate. */
export interface Evaluation {
  readonly evaluator: EvaluatorId;
  readonly kind: EvaluatorKind;
  readonly passed: boolean;
  /** Normalized quality score in [0, 1]. */
  readonly score: number;
  /** Severity of the issue when `passed` is false; `"info"` when it passed. */
  readonly severity: Severity;
  readonly reason: string;
}

/** A check that can be applied to a candidate. Deterministic evaluators are synchronous; the judge is async. */
export interface Evaluator {
  readonly id: EvaluatorId;
  readonly kind: EvaluatorKind;
  evaluate(candidate: Candidate, context: EvaluationContext): Evaluation | Promise<Evaluation>;
}

// --- Rubric and judge --------------------------------------------------------------------------------------

export interface RubricCriterion {
  readonly id: string;
  readonly description: string;
  /** Relative weight, strictly greater than zero. */
  readonly weight: number;
  /** Optional deterministic hints used by the built-in heuristic judge for offline scoring. */
  readonly mustInclude?: readonly string[];
  readonly mustAvoid?: readonly string[];
}

export interface Rubric {
  readonly id: string;
  readonly criteria: readonly RubricCriterion[];
  /** Weighted score in [0, 1] a candidate must reach for a judge to pass it. */
  readonly passThreshold: number;
}

export interface JudgeRequest {
  readonly candidate: string;
  readonly rubric: Rubric;
  readonly prompt?: string;
}

export interface JudgeCriterionScore {
  readonly criterion: string;
  readonly score: number;
  readonly passed: boolean;
  readonly note?: string;
}

export interface JudgeReply {
  /** Overall weighted score in [0, 1]. */
  readonly score: number;
  readonly passed: boolean;
  readonly rationale: string;
  readonly criteria?: readonly JudgeCriterionScore[];
  /** Optional self-reported confidence in [0, 1]. */
  readonly confidence?: number;
}

/** An injectable model-as-judge. The real LLM transport is the caller's concern; tests use a deterministic mock. */
export interface JudgeClient {
  readonly id: JudgeId;
  judge(request: JudgeRequest): Promise<JudgeReply>;
}

// --- Panel (mixture-of-agents cross-verification) ----------------------------------------------------------

/** How many judges must pass for the panel to pass. */
export type Quorum = "majority" | "unanimous" | "any" | { readonly atLeast: number };

export interface PanelVote {
  readonly judge: JudgeId;
  readonly reply: JudgeReply;
  readonly passed: boolean;
}

export interface PanelResult {
  readonly votes: readonly PanelVote[];
  readonly passes: number;
  readonly needed: number;
  readonly passed: boolean;
  readonly meanScore: number;
  /** Fraction of judges agreeing with the majority decision, in [0, 1]. */
  readonly agreement: number;
}

export interface PanelConfig {
  readonly judges: readonly JudgeClient[];
  readonly rubric: Rubric;
  readonly quorum?: Quorum;
}

// --- Verdict ----------------------------------------------------------------------------------------------

export type VerdictOutcome = "pass" | "fail" | "inconclusive";

export interface Finding {
  readonly source: string;
  readonly kind: EvaluatorKind | "panel";
  readonly severity: Severity;
  readonly passed: boolean;
  readonly reason: string;
}

export interface Provenance {
  readonly evaluators: readonly EvaluatorId[];
  readonly judges: readonly JudgeId[];
  readonly contributors: number;
}

/** The developer-defined definition of "passed". */
export interface VerdictPolicy {
  /** Any finding at or above this severity fails the verdict. */
  readonly failAtOrAbove: Severity;
  /** Optional panel quorum requirement. */
  readonly quorum?: Quorum;
  /** Optional minimum aggregate score in [0, 1]. */
  readonly minScore?: number;
}

export interface Verdict {
  readonly id: VerdictId;
  readonly case: CaseId;
  readonly candidate: CandidateId;
  readonly outcome: VerdictOutcome;
  readonly severity: Severity;
  readonly score: number;
  readonly findings: readonly Finding[];
  readonly provenance: Provenance;
  readonly policy: VerdictPolicy;
  /** Milliseconds since the Unix epoch; injectable for deterministic tests and audit sealing. */
  readonly issuedAt: number;
  readonly panel?: PanelResult;
}

// --- Synthesis --------------------------------------------------------------------------------------------

export type SynthesisStrategy = "best-passing" | "highest-score" | "unanimous-pass";

export interface SynthesisCandidateRecord {
  readonly candidate: CandidateId;
  readonly outcome: VerdictOutcome;
  readonly score: number;
  readonly severity: Severity;
}

export interface SynthesisResult {
  readonly strategy: SynthesisStrategy;
  readonly chosen: CandidateId | null;
  readonly content: string | null;
  readonly outcome: VerdictOutcome;
  readonly rationale: string;
  readonly considered: readonly SynthesisCandidateRecord[];
}

// --- Audit chain ------------------------------------------------------------------------------------------

export interface AuditEntry {
  readonly index: number;
  readonly timestamp: number;
  readonly payloadType: string;
  readonly payload: unknown;
  readonly prevHash: string;
  readonly hash: string;
}

export interface ChainVerification {
  readonly valid: boolean;
  readonly length: number;
  readonly brokenAt?: number;
  readonly reason?: string;
}

// --- Signing ----------------------------------------------------------------------------------------------

export interface SigningKeyPairJwk {
  readonly publicKey: Jwk;
  readonly privateKey: Jwk;
}

export interface SignedVerdict {
  readonly verdict: Verdict;
  readonly algorithm: "Ed25519";
  /** base64url-encoded Ed25519 signature over the canonical JSON of `verdict`. */
  readonly signature: string;
  readonly publicKey: Jwk;
  readonly signedAt: number;
}

// --- Tribunal facade configuration ------------------------------------------------------------------------

/** A clock returning milliseconds since the Unix epoch; injectable for deterministic tests. */
export type Clock = () => number;

export interface TribunalConfig {
  readonly evaluators?: readonly Evaluator[];
  readonly panel?: PanelConfig;
  readonly policy?: VerdictPolicy;
  readonly now?: Clock;
}

export interface TribunalSnapshot {
  readonly version: 1;
  readonly evaluators: readonly { readonly id: string; readonly kind: EvaluatorKind }[];
  readonly judges: readonly string[];
  readonly policy: VerdictPolicy;
}

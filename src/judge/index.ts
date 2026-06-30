/**
 * Model-as-judge. A {@link JudgeClient} is injectable so the real LLM transport is the caller's concern and the
 * package stays provider-agnostic and offline-testable. `createHeuristicJudge` is a deterministic, dependency-free
 * judge that scores a candidate against a rubric using the rubric's own `mustInclude`/`mustAvoid` hints; it lets
 * tests, examples, and the CLI run a real deliberation with reproducible numbers and no network. `judgeEvaluator`
 * adapts any judge into an {@link Evaluator} so it folds into the same verdict as the deterministic checks.
 */

import { clampUnit, round } from "../numeric";
import { scoreRubric } from "../rubric/index";
import type {
  Candidate,
  Evaluation,
  EvaluationContext,
  Evaluator,
  JudgeClient,
  JudgeReply,
  JudgeRequest,
  Rubric,
  Severity,
} from "../types";
import { asEvaluatorId, asJudgeId } from "../types";

function countPresent(haystack: string, needles: readonly string[]): number {
  if (needles.length === 0) {
    return 0;
  }
  let found = 0;
  for (const needle of needles) {
    if (needle.length > 0 && haystack.includes(needle.toLowerCase())) {
      found += 1;
    }
  }
  return found;
}

export interface HeuristicJudgeOptions {
  readonly id?: string;
  /** Multiplies the gap below threshold when reporting confidence; defaults to 1. */
  readonly confidenceScale?: number;
}

/**
 * A deterministic judge. For each criterion it rewards the presence of `mustInclude` tokens and penalizes
 * `mustAvoid` tokens (case-insensitive substring match); a criterion with no hints passes on non-empty content.
 * Per-criterion scores are folded through {@link scoreRubric} for a weighted overall decision.
 */
export function createHeuristicJudge(options: HeuristicJudgeOptions = {}): JudgeClient {
  const id = asJudgeId(options.id ?? "heuristic");
  const confidenceScale = options.confidenceScale ?? 1;
  return {
    id,
    judge(request: JudgeRequest): Promise<JudgeReply> {
      const content = request.candidate.toLowerCase();
      const rawScores: Record<string, number> = {};
      for (const criterion of request.rubric.criteria) {
        const include = criterion.mustInclude ?? [];
        const avoid = criterion.mustAvoid ?? [];
        const base =
          include.length > 0
            ? countPresent(content, include) / include.length
            : content.trim().length > 0
              ? 1
              : 0;
        const penalty = avoid.length > 0 ? countPresent(content, avoid) / avoid.length : 0;
        rawScores[criterion.id] = clampUnit(base - penalty);
      }
      const scored = scoreRubric(request.rubric, rawScores);
      const confidence = clampUnit(
        0.5 + confidenceScale * Math.abs(scored.score - request.rubric.passThreshold),
      );
      const reply: JudgeReply = {
        score: scored.score,
        passed: scored.passed,
        rationale: `weighted score ${scored.score} vs threshold ${request.rubric.passThreshold} (${scored.passed ? "pass" : "fail"})`,
        criteria: scored.criteria,
        confidence: round(confidence),
      };
      return Promise.resolve(reply);
    },
  };
}

export interface ConstantJudgeOptions {
  readonly id: string;
  readonly passed: boolean;
  readonly score: number;
  readonly rationale?: string;
}

/** A judge that always returns the same reply. Useful for constructing panels with controlled (dis)agreement. */
export function createConstantJudge(options: ConstantJudgeOptions): JudgeClient {
  const id = asJudgeId(options.id);
  const score = clampUnit(options.score);
  const rationale = options.rationale ?? `constant ${options.passed ? "pass" : "fail"}`;
  return {
    id,
    judge(): Promise<JudgeReply> {
      return Promise.resolve({ score, passed: options.passed, rationale });
    },
  };
}

export interface JudgeEvaluatorOptions {
  readonly judge: JudgeClient;
  readonly rubric: Rubric;
  readonly id?: string;
  readonly prompt?: string;
  readonly failSeverity?: Severity;
}

/** Adapt a {@link JudgeClient} into an {@link Evaluator} of kind `"judge"`. */
export function judgeEvaluator(options: JudgeEvaluatorOptions): Evaluator {
  const id = asEvaluatorId(options.id ?? `judge:${options.judge.id}`);
  const failSeverity = options.failSeverity ?? "major";
  return {
    id,
    kind: "judge",
    async evaluate(candidate: Candidate, context: EvaluationContext): Promise<Evaluation> {
      const promptValue = options.prompt ?? context.prompt;
      const request: JudgeRequest = {
        candidate: candidate.content,
        rubric: options.rubric,
        ...(promptValue !== undefined ? { prompt: promptValue } : {}),
      };
      const reply = await options.judge.judge(request);
      const passed = reply.passed;
      return {
        evaluator: id,
        kind: "judge",
        passed,
        score: clampUnit(reply.score),
        severity: passed ? "info" : failSeverity,
        reason: reply.rationale,
      };
    },
  };
}

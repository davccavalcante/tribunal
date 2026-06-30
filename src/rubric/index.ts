/**
 * Rubrics define what a model-as-judge measures: a weighted set of criteria plus the weighted score a candidate
 * must reach to pass. `scoreRubric` turns per-criterion scores into a single governed result and is shared by
 * the built-in heuristic judge and any caller that wants to aggregate a real model's per-criterion grades.
 */

import { invariant } from "../errors";
import { assertUnit, clampUnit, isFiniteNumber, round } from "../numeric";
import type { JudgeCriterionScore, Rubric, RubricCriterion } from "../types";

export interface RubricInput {
  readonly id: string;
  readonly criteria: readonly RubricCriterion[];
  readonly passThreshold: number;
}

/** Validate and freeze a rubric: non-empty id, at least one criterion, unique ids, positive weights. */
export function defineRubric(input: RubricInput): Rubric {
  invariant(
    typeof input.id === "string" && input.id.length > 0,
    "INVALID_RUBRIC",
    "rubric id must be a non-empty string",
  );
  invariant(
    Array.isArray(input.criteria) && input.criteria.length > 0,
    "INVALID_RUBRIC",
    "rubric must declare at least one criterion",
  );
  assertUnit(input.passThreshold, "rubric.passThreshold");

  const seen = new Set<string>();
  for (const criterion of input.criteria) {
    invariant(
      typeof criterion.id === "string" && criterion.id.length > 0,
      "INVALID_RUBRIC",
      "every criterion needs a non-empty id",
    );
    invariant(!seen.has(criterion.id), "INVALID_RUBRIC", `duplicate criterion id: ${criterion.id}`);
    seen.add(criterion.id);
    invariant(
      isFiniteNumber(criterion.weight) && criterion.weight > 0,
      "INVALID_RUBRIC",
      `criterion ${criterion.id} weight must be a finite number greater than 0`,
      { weight: criterion.weight },
    );
  }

  return {
    id: input.id,
    passThreshold: input.passThreshold,
    criteria: input.criteria.map((criterion) => ({ ...criterion })),
  };
}

/** Sum of all criterion weights. */
export function totalWeight(rubric: Rubric): number {
  let total = 0;
  for (const criterion of rubric.criteria) {
    total += criterion.weight;
  }
  return total;
}

export interface RubricScore {
  readonly score: number;
  readonly passed: boolean;
  readonly criteria: readonly JudgeCriterionScore[];
}

/**
 * Combine per-criterion scores (raw values in [0, 1] keyed by criterion id) into a weighted overall score and a
 * pass decision. Missing scores default to 0, which fails the criterion; unknown ids are ignored.
 */
export function scoreRubric(rubric: Rubric, scores: Readonly<Record<string, number>>): RubricScore {
  const total = totalWeight(rubric);
  invariant(total > 0, "INVALID_RUBRIC", "rubric total weight must be greater than 0");

  let weighted = 0;
  const criteria: JudgeCriterionScore[] = [];
  for (const criterion of rubric.criteria) {
    const raw = Object.hasOwn(scores, criterion.id) ? scores[criterion.id] : 0;
    const value = clampUnit(typeof raw === "number" ? raw : 0);
    weighted += value * criterion.weight;
    criteria.push({
      criterion: criterion.id,
      score: round(value),
      passed: value >= rubric.passThreshold,
    });
  }

  const overall = round(weighted / total);
  return {
    score: overall,
    passed: overall >= rubric.passThreshold,
    criteria,
  };
}

/** A compact human-readable summary of a rubric, suitable for embedding in a Verifier prompt. */
export function summarizeRubric(rubric: Rubric): string {
  return rubric.criteria
    .map((criterion) => `- [${criterion.id}] (weight ${criterion.weight}) ${criterion.description}`)
    .join("\n");
}

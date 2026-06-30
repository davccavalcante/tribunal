/**
 * Deterministic evaluators plus the runner that applies a set of them to a candidate. These are the cheap,
 * offline checks the briefing calls for (latency, schema validity, regular expression, exact match); the
 * model-as-judge evaluator lives in `../judge` because it depends on an injected client. Every evaluator
 * returns a typed {@link Evaluation} so the verdict layer can fold them all into one governed outcome.
 */

import { invariant, TribunalError } from "../errors";
import { clampUnit } from "../numeric";
import type { Candidate, Evaluation, EvaluationContext, Evaluator, EvaluatorId, Severity } from "../types";
import { asEvaluatorId } from "../types";

const DEFAULT_FAIL_SEVERITY: Severity = "major";

function evaluation(
  evaluator: EvaluatorId,
  kind: Evaluation["kind"],
  passed: boolean,
  score: number,
  severity: Severity,
  reason: string,
): Evaluation {
  return { evaluator, kind, passed, score: clampUnit(score), severity: passed ? "info" : severity, reason };
}

// --- Latency -----------------------------------------------------------------------------------------------

export interface LatencyEvaluatorOptions {
  readonly maxMs: number;
  readonly id?: string;
  readonly failSeverity?: Severity;
}

/** Passes when the candidate was produced within `maxMs`. A candidate with no recorded latency is skipped (passes). */
export function latencyEvaluator(options: LatencyEvaluatorOptions): Evaluator {
  invariant(
    Number.isFinite(options.maxMs) && options.maxMs > 0,
    "INVALID_EVALUATOR",
    "latency maxMs must be > 0",
  );
  const id = asEvaluatorId(options.id ?? `latency:${options.maxMs}ms`);
  const failSeverity = options.failSeverity ?? DEFAULT_FAIL_SEVERITY;
  return {
    id,
    kind: "latency",
    evaluate(candidate: Candidate): Evaluation {
      if (candidate.latencyMs === undefined) {
        return evaluation(id, "latency", true, 1, failSeverity, "latency not recorded; check skipped");
      }
      const passed = candidate.latencyMs <= options.maxMs;
      const score = passed ? 1 : clampUnit(options.maxMs / candidate.latencyMs);
      return evaluation(
        id,
        "latency",
        passed,
        score,
        failSeverity,
        passed
          ? `latency ${candidate.latencyMs}ms within ${options.maxMs}ms`
          : `latency ${candidate.latencyMs}ms exceeds ${options.maxMs}ms`,
      );
    },
  };
}

// --- Schema ------------------------------------------------------------------------------------------------

export type SchemaType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";

/** A minimal, dependency-free JSON shape specification. */
export interface SchemaSpec {
  readonly type?: SchemaType;
  readonly required?: readonly string[];
  readonly properties?: Readonly<Record<string, SchemaSpec>>;
  readonly items?: SchemaSpec;
}

function typeOfJson(value: unknown): SchemaType {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? "integer" : "number";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  if (typeof value === "string") {
    return "string";
  }
  return "object";
}

function matchesType(actual: SchemaType, expected: SchemaType): boolean {
  if (expected === "number") {
    return actual === "number" || actual === "integer";
  }
  return actual === expected;
}

/** Validate a parsed value against a {@link SchemaSpec}, returning the first violation message or `null`. */
export function validateSchema(value: unknown, spec: SchemaSpec, path = "$"): string | null {
  if (spec.type !== undefined) {
    const actual = typeOfJson(value);
    if (!matchesType(actual, spec.type)) {
      return `${path}: expected ${spec.type}, got ${actual}`;
    }
  }
  if (spec.properties !== undefined || spec.required !== undefined) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return `${path}: expected object`;
    }
    const record = value as Record<string, unknown>;
    for (const key of spec.required ?? []) {
      if (!Object.hasOwn(record, key)) {
        return `${path}: missing required property "${key}"`;
      }
    }
    for (const [key, childSpec] of Object.entries(spec.properties ?? {})) {
      if (Object.hasOwn(record, key)) {
        const childError = validateSchema(record[key], childSpec, `${path}.${key}`);
        if (childError !== null) {
          return childError;
        }
      }
    }
  }
  if (spec.items !== undefined) {
    if (!Array.isArray(value)) {
      return `${path}: expected array`;
    }
    for (let index = 0; index < value.length; index += 1) {
      const childError = validateSchema(value[index], spec.items, `${path}[${index}]`);
      if (childError !== null) {
        return childError;
      }
    }
  }
  return null;
}

export interface SchemaEvaluatorOptions {
  readonly schema: SchemaSpec;
  readonly id?: string;
  readonly failSeverity?: Severity;
}

/** Passes when the candidate content parses as JSON and conforms to the given schema. */
export function schemaEvaluator(options: SchemaEvaluatorOptions): Evaluator {
  const id = asEvaluatorId(options.id ?? `schema:${options.schema.type ?? "object"}`);
  const failSeverity = options.failSeverity ?? DEFAULT_FAIL_SEVERITY;
  return {
    id,
    kind: "schema",
    evaluate(candidate: Candidate): Evaluation {
      let parsed: unknown;
      try {
        parsed = JSON.parse(candidate.content);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return evaluation(id, "schema", false, 0, failSeverity, `content is not valid JSON: ${message}`);
      }
      const violation = validateSchema(parsed, options.schema);
      if (violation !== null) {
        return evaluation(id, "schema", false, 0, failSeverity, `schema violation ${violation}`);
      }
      return evaluation(id, "schema", true, 1, failSeverity, "content matches schema");
    },
  };
}

// --- Regex -------------------------------------------------------------------------------------------------

export interface RegexEvaluatorOptions {
  readonly pattern: string | RegExp;
  readonly id?: string;
  readonly flags?: string;
  /** When false, the candidate passes only if the pattern does NOT match. Defaults to true. */
  readonly mustMatch?: boolean;
  readonly failSeverity?: Severity;
}

/** Passes when the candidate content matches (or, with `mustMatch: false`, does not match) a regular expression. */
export function regexEvaluator(options: RegexEvaluatorOptions): Evaluator {
  let regex: RegExp;
  try {
    regex = options.pattern instanceof RegExp ? options.pattern : new RegExp(options.pattern, options.flags);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TribunalError("INVALID_EVALUATOR", `invalid regular expression: ${message}`);
  }
  const mustMatch = options.mustMatch ?? true;
  const id = asEvaluatorId(options.id ?? `regex:${regex.source}`);
  const failSeverity = options.failSeverity ?? DEFAULT_FAIL_SEVERITY;
  return {
    id,
    kind: "regex",
    evaluate(candidate: Candidate): Evaluation {
      const matched = regex.test(candidate.content);
      const passed = mustMatch ? matched : !matched;
      return evaluation(
        id,
        "regex",
        passed,
        passed ? 1 : 0,
        failSeverity,
        passed
          ? `pattern ${mustMatch ? "matched" : "absent"} as required`
          : `pattern ${mustMatch ? "did not match" : "matched"} /${regex.source}/`,
      );
    },
  };
}

// --- Exact match -------------------------------------------------------------------------------------------

export interface ExactMatchEvaluatorOptions {
  readonly expected?: string;
  readonly id?: string;
  readonly normalizeWhitespace?: boolean;
  readonly caseInsensitive?: boolean;
  readonly failSeverity?: Severity;
}

function normalize(text: string, options: ExactMatchEvaluatorOptions): string {
  let result = text;
  if (options.normalizeWhitespace === true) {
    result = result.trim().replace(/\s+/g, " ");
  }
  if (options.caseInsensitive === true) {
    result = result.toLowerCase();
  }
  return result;
}

/** Passes when the candidate content equals the expected string (from options or the evaluation context). */
export function exactMatchEvaluator(options: ExactMatchEvaluatorOptions = {}): Evaluator {
  const id = asEvaluatorId(options.id ?? "exact-match");
  const failSeverity = options.failSeverity ?? DEFAULT_FAIL_SEVERITY;
  return {
    id,
    kind: "exact-match",
    evaluate(candidate: Candidate, context: EvaluationContext): Evaluation {
      const expected = options.expected ?? context.expected;
      invariant(
        expected !== undefined,
        "INVALID_CONFIG",
        "exact-match needs an expected value via options or context",
      );
      const passed = normalize(candidate.content, options) === normalize(expected, options);
      return evaluation(
        id,
        "exact-match",
        passed,
        passed ? 1 : 0,
        failSeverity,
        passed ? "content equals expected" : "content differs from expected",
      );
    },
  };
}

// --- Registry and runner -----------------------------------------------------------------------------------

/** A small ordered registry of evaluators keyed by id, rejecting duplicates. */
export class EvaluatorRegistry {
  private readonly byId = new Map<string, Evaluator>();

  constructor(evaluators: readonly Evaluator[] = []) {
    for (const evaluator of evaluators) {
      this.add(evaluator);
    }
  }

  add(evaluator: Evaluator): this {
    invariant(!this.byId.has(evaluator.id), "INVALID_EVALUATOR", `duplicate evaluator id: ${evaluator.id}`);
    this.byId.set(evaluator.id, evaluator);
    return this;
  }

  get size(): number {
    return this.byId.size;
  }

  list(): readonly Evaluator[] {
    return [...this.byId.values()];
  }
}

/** Apply every evaluator to a candidate, awaiting the async ones, and return their evaluations in order. */
export async function runEvaluators(
  evaluators: readonly Evaluator[],
  candidate: Candidate,
  context: EvaluationContext = {},
): Promise<readonly Evaluation[]> {
  return Promise.all(evaluators.map((evaluator) => evaluator.evaluate(candidate, context)));
}

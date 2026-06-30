/**
 * Pure parsers and validators for the JSON shapes Tribunal works with. Kept free of any `node:` import so both
 * the Node loaders and the CLI command layer can validate untrusted JSON the same way, and so the command layer
 * stays testable with injected input.
 */

import { invariant, type TribunalErrorCode } from "./errors";
import { defineRubric } from "./rubric/index";
import type { Candidate, Rubric, RubricCriterion, VerificationCase } from "./types";
import { asCandidateId, asCaseId } from "./types";

function asRecord(value: unknown, code: TribunalErrorCode, message: string): Record<string, unknown> {
  invariant(value !== null && typeof value === "object" && !Array.isArray(value), code, message);
  return value as Record<string, unknown>;
}

/** Parse and validate a single {@link Candidate}. */
export function parseCandidate(raw: unknown, index: number): Candidate {
  const record = asRecord(raw, "INVALID_CANDIDATE", `candidate at index ${index} must be an object`);
  const id = record["id"];
  const content = record["content"];
  invariant(
    typeof id === "string" && id.length > 0,
    "INVALID_CANDIDATE",
    `candidate at index ${index} needs a string id`,
  );
  invariant(typeof content === "string", "INVALID_CANDIDATE", `candidate ${id} needs string content`);
  const latencyMs = record["latencyMs"];
  return {
    id: asCandidateId(id),
    content,
    ...(typeof latencyMs === "number" ? { latencyMs } : {}),
  };
}

/** Parse and validate a {@link VerificationCase}. */
export function parseCase(raw: unknown): VerificationCase {
  const record = asRecord(raw, "INVALID_CASE", "a case must be an object");
  const id = record["id"];
  invariant(typeof id === "string" && id.length > 0, "INVALID_CASE", "a case needs a string id");
  const candidates = record["candidates"];
  invariant(
    Array.isArray(candidates) && candidates.length > 0,
    "INVALID_CASE",
    "a case needs a non-empty candidates array",
  );
  const prompt = record["prompt"];
  const expected = record["expected"];
  return {
    id: asCaseId(id),
    candidates: candidates.map((candidate, index) => parseCandidate(candidate, index)),
    ...(typeof prompt === "string" ? { prompt } : {}),
    ...(typeof expected === "string" ? { expected } : {}),
  };
}

/** Parse and validate a {@link Rubric}, running it through {@link defineRubric}. */
export function parseRubric(raw: unknown): Rubric {
  const record = asRecord(raw, "INVALID_RUBRIC", "a rubric must be an object");
  const id = record["id"];
  const criteria = record["criteria"];
  const passThreshold = record["passThreshold"];
  invariant(typeof id === "string", "INVALID_RUBRIC", "rubric id must be a string");
  invariant(Array.isArray(criteria), "INVALID_RUBRIC", "rubric criteria must be an array");
  invariant(typeof passThreshold === "number", "INVALID_RUBRIC", "rubric passThreshold must be a number");
  return defineRubric({ id, criteria: criteria as readonly RubricCriterion[], passThreshold });
}

import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import {
  EvaluatorRegistry,
  exactMatchEvaluator,
  latencyEvaluator,
  regexEvaluator,
  runEvaluators,
  schemaEvaluator,
  validateSchema,
} from "../src/evaluators/index";
import type { Candidate } from "../src/types";
import { asCandidateId } from "../src/types";

function candidate(content: string, extra: Partial<Candidate> = {}): Candidate {
  return { id: asCandidateId("c1"), content, ...extra };
}

describe("latencyEvaluator", () => {
  it("passes within budget, fails over budget, and skips when unmeasured", async () => {
    const evaluator = latencyEvaluator({ maxMs: 1000, failSeverity: "major" });
    const ok = await evaluator.evaluate(candidate("x", { latencyMs: 500 }), {});
    expect(ok.passed).toBe(true);
    expect(ok.severity).toBe("info");
    const slow = await evaluator.evaluate(candidate("x", { latencyMs: 4000 }), {});
    expect(slow.passed).toBe(false);
    expect(slow.severity).toBe("major");
    expect(slow.score).toBeCloseTo(0.25, 5);
    const missing = await evaluator.evaluate(candidate("x"), {});
    expect(missing.passed).toBe(true);
    expect(missing.reason).toContain("not recorded");
  });

  it("rejects a non-positive budget", () => {
    expect(() => latencyEvaluator({ maxMs: 0 })).toThrowError(TribunalError);
  });
});

describe("schemaEvaluator", () => {
  const evaluator = schemaEvaluator({
    schema: { type: "object", required: ["name"], properties: { name: { type: "string" } } },
  });

  it("passes conforming JSON", async () => {
    const result = await evaluator.evaluate(candidate('{"name":"ada"}'), {});
    expect(result.passed).toBe(true);
  });

  it("fails invalid JSON, missing required, and wrong types", async () => {
    expect((await evaluator.evaluate(candidate("not json"), {})).passed).toBe(false);
    expect((await evaluator.evaluate(candidate('{"other":1}'), {})).passed).toBe(false);
    expect((await evaluator.evaluate(candidate('{"name":5}'), {})).passed).toBe(false);
  });
});

describe("validateSchema", () => {
  it("checks types, arrays, integers, and nested objects", () => {
    expect(validateSchema(5, { type: "integer" })).toBeNull();
    expect(validateSchema(5.5, { type: "integer" })).not.toBeNull();
    expect(validateSchema(5.5, { type: "number" })).toBeNull();
    expect(validateSchema([1, 2], { type: "array", items: { type: "number" } })).toBeNull();
    expect(validateSchema([1, "x"], { items: { type: "number" } })).not.toBeNull();
    expect(validateSchema("x", { items: { type: "number" } })).not.toBeNull();
    expect(validateSchema(null, { required: ["a"] })).not.toBeNull();
    expect(
      validateSchema({ a: { b: 1 } }, { properties: { a: { properties: { b: { type: "string" } } } } }),
    ).not.toBeNull();
  });
});

describe("regexEvaluator", () => {
  it("matches and inverts with mustMatch", async () => {
    const mustMatch = regexEvaluator({ pattern: "ok", id: "r-ok" });
    expect((await mustMatch.evaluate(candidate("all ok"), {})).passed).toBe(true);
    expect((await mustMatch.evaluate(candidate("bad"), {})).passed).toBe(false);
    const mustNot = regexEvaluator({ pattern: /secret/, mustMatch: false });
    expect((await mustNot.evaluate(candidate("clean"), {})).passed).toBe(true);
    expect((await mustNot.evaluate(candidate("a secret"), {})).passed).toBe(false);
  });

  it("throws on an invalid pattern", () => {
    expect(() => regexEvaluator({ pattern: "(" })).toThrowError(TribunalError);
  });
});

describe("exactMatchEvaluator", () => {
  it("compares with optional normalization and context fallback", async () => {
    const fixed = exactMatchEvaluator({ expected: "Yes" });
    expect((await fixed.evaluate(candidate("Yes"), {})).passed).toBe(true);
    expect((await fixed.evaluate(candidate("no"), {})).passed).toBe(false);
    const lenient = exactMatchEvaluator({ normalizeWhitespace: true, caseInsensitive: true });
    expect((await lenient.evaluate(candidate("  Hello   World "), { expected: "hello world" })).passed).toBe(
      true,
    );
  });

  it("throws when no expected value is available", () => {
    const evaluator = exactMatchEvaluator();
    expect(() => evaluator.evaluate(candidate("x"), {})).toThrowError(TribunalError);
  });
});

describe("EvaluatorRegistry and runEvaluators", () => {
  it("registers evaluators and rejects duplicates", () => {
    const registry = new EvaluatorRegistry([latencyEvaluator({ maxMs: 100, id: "lat" })]);
    expect(registry.size).toBe(1);
    expect(() => registry.add(latencyEvaluator({ maxMs: 200, id: "lat" }))).toThrowError(TribunalError);
    registry.add(regexEvaluator({ pattern: "a", id: "rx" }));
    expect(registry.list()).toHaveLength(2);
  });

  it("runs every evaluator over a candidate", async () => {
    const results = await runEvaluators(
      [latencyEvaluator({ maxMs: 100, id: "lat" }), regexEvaluator({ pattern: "a", id: "rx" })],
      candidate("a", { latencyMs: 50 }),
    );
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.passed)).toBe(true);
  });
});

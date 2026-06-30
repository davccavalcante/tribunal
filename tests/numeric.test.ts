import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { assertUnit, clampUnit, isFiniteNumber, mean, round } from "../src/numeric";

describe("isFiniteNumber", () => {
  it("accepts finite numbers and rejects everything else", () => {
    expect(isFiniteNumber(1.5)).toBe(true);
    expect(isFiniteNumber(Number.NaN)).toBe(false);
    expect(isFiniteNumber(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isFiniteNumber("1")).toBe(false);
  });
});

describe("assertUnit", () => {
  it("passes for values in [0, 1]", () => {
    expect(() => assertUnit(0, "x")).not.toThrow();
    expect(() => assertUnit(1, "x")).not.toThrow();
  });

  it("throws NUMERIC outside [0, 1] or for non-finite values", () => {
    expect(() => assertUnit(1.1, "x")).toThrowError(TribunalError);
    expect(() => assertUnit(-0.1, "x")).toThrowError(TribunalError);
    expect(() => assertUnit(Number.NaN, "x")).toThrowError(TribunalError);
  });
});

describe("clampUnit", () => {
  it("clamps to [0, 1] and maps non-finite to 0", () => {
    expect(clampUnit(0.5)).toBe(0.5);
    expect(clampUnit(-2)).toBe(0);
    expect(clampUnit(2)).toBe(1);
    expect(clampUnit(Number.NaN)).toBe(0);
  });
});

describe("round", () => {
  it("rounds to six digits by default and honors a custom precision", () => {
    expect(round(1 / 3)).toBe(0.333333);
    expect(round(1 / 3, 2)).toBe(0.33);
  });
});

describe("mean", () => {
  it("averages a list and returns 0 for an empty list", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(mean([])).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { invariant, isTribunalError, TribunalError } from "../src/errors";

describe("TribunalError", () => {
  it("carries a machine-readable code and optional details", () => {
    const error = new TribunalError("INVALID_CONFIG", "bad config", { field: "x" });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("TribunalError");
    expect(error.code).toBe("INVALID_CONFIG");
    expect(error.details).toEqual({ field: "x" });
  });

  it("leaves details undefined when not provided", () => {
    const error = new TribunalError("NUMERIC", "nope");
    expect(error.details).toBeUndefined();
  });
});

describe("invariant", () => {
  it("does nothing when the condition holds", () => {
    expect(() => invariant(true, "INVALID_STATE", "ok")).not.toThrow();
  });

  it("throws a TribunalError with the given code when the condition fails", () => {
    expect(() => invariant(false, "INVALID_VERDICT", "boom", { a: 1 })).toThrowError(TribunalError);
    try {
      invariant(0, "INVALID_VERDICT", "boom", { a: 1 });
    } catch (error) {
      expect(isTribunalError(error)).toBe(true);
      if (isTribunalError(error)) {
        expect(error.code).toBe("INVALID_VERDICT");
        expect(error.details).toEqual({ a: 1 });
      }
    }
  });
});

describe("isTribunalError", () => {
  it("narrows TribunalError and rejects other values", () => {
    expect(isTribunalError(new TribunalError("NUMERIC", "x"))).toBe(true);
    expect(isTribunalError(new Error("plain"))).toBe(false);
    expect(isTribunalError("nope")).toBe(false);
  });
});

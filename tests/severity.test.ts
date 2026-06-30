import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import {
  assertSeverity,
  compareSeverity,
  isAtLeast,
  isSeverity,
  maxSeverity,
  SEVERITY_ORDER,
  severityRank,
} from "../src/severity";

describe("severity ladder", () => {
  it("orders seven levels from info to blocker", () => {
    expect(SEVERITY_ORDER).toHaveLength(7);
    expect(SEVERITY_ORDER[0]).toBe("info");
    expect(SEVERITY_ORDER[6]).toBe("blocker");
    expect(severityRank("info")).toBe(0);
    expect(severityRank("blocker")).toBe(6);
  });

  it("compares severities by rank", () => {
    expect(compareSeverity("low", "major")).toBeLessThan(0);
    expect(compareSeverity("blocker", "info")).toBeGreaterThan(0);
    expect(compareSeverity("minor", "minor")).toBe(0);
  });

  it("finds the worst severity, defaulting to info for an empty list", () => {
    expect(maxSeverity(["low", "critical", "minor"])).toBe("critical");
    expect(maxSeverity([])).toBe("info");
  });

  it("tests at-least thresholds", () => {
    expect(isAtLeast("major", "minor")).toBe(true);
    expect(isAtLeast("low", "major")).toBe(false);
    expect(isAtLeast("blocker", "blocker")).toBe(true);
  });

  it("guards and asserts validity", () => {
    expect(isSeverity("major")).toBe(true);
    expect(isSeverity("nope")).toBe(false);
    expect(isSeverity(7)).toBe(false);
    expect(() => assertSeverity("critical")).not.toThrow();
    expect(() => assertSeverity("huge")).toThrowError(TribunalError);
  });
});

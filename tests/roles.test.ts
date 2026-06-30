import { describe, expect, it } from "vitest";
import { TribunalError } from "../src/errors";
import { composeVerifierSystem, describeRole, isRole, ROLE_DEFINITIONS, ROLES } from "../src/roles/index";

describe("roles", () => {
  it("declares the three deliberation roles", () => {
    expect(ROLES).toEqual(["thinker", "worker", "verifier"]);
  });

  it("describes each role", () => {
    expect(describeRole("verifier")).toBe(ROLE_DEFINITIONS.verifier);
    expect(describeRole("thinker").purpose).toContain("criteria");
  });

  it("guards role values", () => {
    expect(isRole("worker")).toBe(true);
    expect(isRole("judge")).toBe(false);
  });

  it("rejects an unknown role at describeRole via a cast", () => {
    expect(() => describeRole("ghost" as unknown as "verifier")).toThrowError(TribunalError);
  });

  it("composes a verifier system prompt with and without a rubric summary", () => {
    const base = composeVerifierSystem();
    expect(base).toBe(ROLE_DEFINITIONS.verifier.systemScaffold);
    const withSummary = composeVerifierSystem("- [a] cover the point");
    expect(withSummary).toContain("Criteria:");
    expect(withSummary).toContain("- [a] cover the point");
    expect(composeVerifierSystem("")).toBe(base);
  });
});

/**
 * The seven-level verdict severity ladder and its ordering helpers. Severity is the spine of the governed
 * verdict: every finding carries one, the verdict's overall severity is the worst of its findings, and the
 * developer-defined policy fails a verdict when any finding lands at or above a chosen threshold.
 */

import { invariant } from "./errors";
import type { Severity } from "./types";

/** Severity values from least to most serious. The index is the rank used for comparison. */
export const SEVERITY_ORDER: readonly Severity[] = [
  "info",
  "low",
  "minor",
  "moderate",
  "major",
  "critical",
  "blocker",
];

const SEVERITY_SET: ReadonlySet<string> = new Set(SEVERITY_ORDER);

/** The numeric rank of a severity, from 0 (`info`) to 6 (`blocker`). */
export function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity);
}

/** Negative if `a` is less severe than `b`, zero if equal, positive if more severe. */
export function compareSeverity(a: Severity, b: Severity): number {
  return severityRank(a) - severityRank(b);
}

/** The most severe value in a list; an empty list yields `"info"`. */
export function maxSeverity(values: readonly Severity[]): Severity {
  let worst: Severity = "info";
  for (const value of values) {
    if (severityRank(value) > severityRank(worst)) {
      worst = value;
    }
  }
  return worst;
}

/** Whether `severity` is at least as serious as `threshold`. */
export function isAtLeast(severity: Severity, threshold: Severity): boolean {
  return severityRank(severity) >= severityRank(threshold);
}

/** Type guard for a valid severity string. */
export function isSeverity(value: unknown): value is Severity {
  return typeof value === "string" && SEVERITY_SET.has(value);
}

/** Assert that an unknown value is a valid severity. */
export function assertSeverity(value: unknown): asserts value is Severity {
  invariant(isSeverity(value), "INVALID_SEVERITY", `Unknown severity: ${String(value)}`, {
    allowed: SEVERITY_ORDER,
  });
}

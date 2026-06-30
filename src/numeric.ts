/** Small numeric guards shared across evaluators, judges, panels, and verdicts. */

import { invariant } from "./errors";

/** Type guard for a finite (non-NaN, non-Infinity) number. */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Assert a value is a finite number within the unit interval [0, 1]. */
export function assertUnit(value: number, label: string): void {
  invariant(
    isFiniteNumber(value) && value >= 0 && value <= 1,
    "NUMERIC",
    `${label} must be a finite number in [0, 1]`,
    {
      value,
    },
  );
}

/** Coerce any value into the unit interval [0, 1]; non-finite input maps to 0. */
export function clampUnit(value: number): number {
  if (!isFiniteNumber(value)) {
    return 0;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

/** Round to a fixed number of fractional digits for stable display and serialization. */
export function round(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Arithmetic mean of a list; an empty list yields 0. */
export function mean(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total / values.length;
}

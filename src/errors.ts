/**
 * Tribunal error model. A single error type carries a stable machine-readable code so callers can branch
 * on `error.code` instead of parsing message text, plus an optional structured `details` bag for diagnostics.
 */

export type TribunalErrorCode =
  | "INVALID_CONFIG"
  | "INVALID_EVALUATOR"
  | "INVALID_CANDIDATE"
  | "INVALID_CASE"
  | "INVALID_ROLE"
  | "INVALID_RUBRIC"
  | "INVALID_PANEL"
  | "INVALID_VERDICT"
  | "INVALID_SEVERITY"
  | "INVALID_SIGNATURE"
  | "INVALID_STATE"
  | "INVALID_SNAPSHOT"
  | "NUMERIC";

/** The single error class raised across the package. */
export class TribunalError extends Error {
  readonly code: TribunalErrorCode;
  readonly details: Readonly<Record<string, unknown>> | undefined;

  constructor(code: TribunalErrorCode, message: string, details?: Readonly<Record<string, unknown>>) {
    super(message);
    this.name = "TribunalError";
    this.code = code;
    this.details = details;
    // Preserve the prototype chain across transpilation targets so `instanceof` holds.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Throw a {@link TribunalError} with the given code when `condition` is falsy. */
export function invariant(
  condition: unknown,
  code: TribunalErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): asserts condition {
  if (!condition) {
    throw new TribunalError(code, message, details);
  }
}

/** Narrow an unknown thrown value to a {@link TribunalError}. */
export function isTribunalError(value: unknown): value is TribunalError {
  return value instanceof TribunalError;
}

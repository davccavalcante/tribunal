/**
 * Node-only loaders. This is the single entry point that imports `node:` builtins; everything else in the
 * package is node-free. These helpers read and validate the JSON shapes the CLI works with: cases, rubrics,
 * signing key pairs, verdicts, and audit chains.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { invariant, TribunalError, type TribunalErrorCode } from "../errors";
import { parseCase, parseRubric } from "../parse";
import type {
  AuditEntry,
  Jwk,
  Rubric,
  SignedVerdict,
  SigningKeyPairJwk,
  Verdict,
  VerificationCase,
} from "../types";

/** Read and parse a JSON file, raising a {@link TribunalError} on missing file or invalid JSON. */
export function readJsonFile(path: string): unknown {
  const resolved = resolve(path);
  let text: string;
  try {
    text = readFileSync(resolved, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TribunalError("INVALID_CONFIG", `cannot read file ${resolved}: ${message}`, { path: resolved });
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TribunalError("INVALID_CONFIG", `file ${resolved} is not valid JSON: ${message}`, {
      path: resolved,
    });
  }
}

/** Write a value as pretty-printed JSON. */
export function writeJsonFile(path: string, value: unknown): void {
  writeFileSync(resolve(path), `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function asRecord(value: unknown, code: TribunalErrorCode, message: string): Record<string, unknown> {
  invariant(value !== null && typeof value === "object" && !Array.isArray(value), code, message);
  return value as Record<string, unknown>;
}

/** Load and validate a {@link VerificationCase} from a JSON file. */
export function loadCase(path: string): VerificationCase {
  return parseCase(readJsonFile(path));
}

/** Load and validate a {@link Rubric} from a JSON file. */
export function loadRubric(path: string): Rubric {
  return parseRubric(readJsonFile(path));
}

/** Load a signing key pair (two JWKs) from a JSON file. */
export function loadKeyPair(path: string): SigningKeyPairJwk {
  const record = asRecord(readJsonFile(path), "INVALID_CONFIG", "a key pair file must be an object");
  const publicKey = record["publicKey"];
  const privateKey = record["privateKey"];
  invariant(
    publicKey !== null &&
      typeof publicKey === "object" &&
      privateKey !== null &&
      typeof privateKey === "object",
    "INVALID_CONFIG",
    "a key pair file needs object publicKey and privateKey JWKs",
  );
  return { publicKey: publicKey as Jwk, privateKey: privateKey as Jwk };
}

/** Load a verdict, or a signed-verdict envelope, from a JSON file, returning the inner {@link Verdict}. */
export function loadVerdict(path: string): Verdict {
  const record = asRecord(readJsonFile(path), "INVALID_VERDICT", "a verdict file must be an object");
  if (record["verdict"] !== undefined && record["signature"] !== undefined) {
    return (record as unknown as SignedVerdict).verdict;
  }
  return record as unknown as Verdict;
}

/** Load an audit chain (array of entries) from a JSON file. */
export function loadChain(path: string): readonly AuditEntry[] {
  const raw = readJsonFile(path);
  invariant(Array.isArray(raw), "INVALID_STATE", "an audit chain file must be a JSON array of entries");
  return raw as AuditEntry[];
}

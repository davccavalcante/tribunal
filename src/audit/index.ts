/**
 * Tamper-evident audit chain. Each entry seals a payload (typically a signed verdict) with a SHA-256 hash over
 * its index, timestamp, payload, and the previous entry's hash, so altering any past entry breaks every hash
 * after it. `verifyChain` recomputes the whole chain and reports the first broken index. This is the immutable
 * register half of the "code review plus Tribunal" model: multiple judges, a signed verdict, an unforgeable log.
 */

import { canonicalize } from "../canonical";
import { invariant } from "../errors";
import type { AuditEntry, ChainVerification, SignedVerdict } from "../types";
import { sha256Hex } from "../webcrypto";

/** The hash that precedes the first entry (64 zero hex digits). */
export const GENESIS_HASH = "0".repeat(64);

async function hashEntry(
  index: number,
  timestamp: number,
  payloadType: string,
  payload: unknown,
  prevHash: string,
): Promise<string> {
  return sha256Hex(canonicalize({ index, timestamp, payloadType, payload, prevHash }));
}

/** An append-only SHA-256 hash chain of arbitrary payloads. */
export class AuditChain {
  private readonly records: AuditEntry[];

  constructor(initial: readonly AuditEntry[] = []) {
    this.records = [...initial];
  }

  get length(): number {
    return this.records.length;
  }

  get head(): AuditEntry | undefined {
    return this.records[this.records.length - 1];
  }

  /** Append a payload, linking it to the current head, and return the sealed entry. */
  async append(payloadType: string, payload: unknown, timestamp: number): Promise<AuditEntry> {
    const index = this.records.length;
    const prevHash = this.head?.hash ?? GENESIS_HASH;
    const hash = await hashEntry(index, timestamp, payloadType, payload, prevHash);
    const entry: AuditEntry = { index, timestamp, payloadType, payload, prevHash, hash };
    this.records.push(entry);
    return entry;
  }

  /** A defensive copy of the sealed entries. */
  toArray(): readonly AuditEntry[] {
    return [...this.records];
  }
}

/** Seal a signed verdict into the chain, defaulting the timestamp to when it was signed. */
export async function sealVerdict(
  chain: AuditChain,
  signed: SignedVerdict,
  timestamp?: number,
): Promise<AuditEntry> {
  return chain.append("signed-verdict", signed, timestamp ?? signed.signedAt);
}

/** Recompute the entire chain and report whether it is intact, and the first broken index if not. */
export async function verifyChain(entries: readonly AuditEntry[]): Promise<ChainVerification> {
  let prevHash = GENESIS_HASH;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    invariant(entry !== undefined, "INVALID_STATE", "missing audit entry");
    if (entry.index !== index) {
      return { valid: false, length: entries.length, brokenAt: index, reason: "index mismatch" };
    }
    if (entry.prevHash !== prevHash) {
      return { valid: false, length: entries.length, brokenAt: index, reason: "prevHash mismatch" };
    }
    const recomputed = await hashEntry(
      entry.index,
      entry.timestamp,
      entry.payloadType,
      entry.payload,
      entry.prevHash,
    );
    if (recomputed !== entry.hash) {
      return { valid: false, length: entries.length, brokenAt: index, reason: "hash mismatch" };
    }
    prevHash = entry.hash;
  }
  return { valid: true, length: entries.length };
}

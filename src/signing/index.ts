/**
 * Ed25519 verdict signing over Web Crypto. A signed verdict carries a base64url Ed25519 signature over the
 * canonical JSON of the verdict plus the public key needed to check it, so anyone can verify that a verdict was
 * issued by the holder of the private key and has not been altered. This is the cryptographic half of governance,
 * the part the developer defines what "passed" means and then signs.
 */

import { canonicalize, utf8 } from "../canonical";
import { invariant } from "../errors";
import type { Jwk, SignedVerdict, SigningKeyPairJwk, Verdict } from "../types";
import { fromBase64Url, subtle, toBase64Url } from "../webcrypto";

const ALGORITHM = { name: "Ed25519" } as const;

/** Generate an exportable Ed25519 key pair as JWKs. */
export async function generateSigningKeyPair(): Promise<SigningKeyPairJwk> {
  const generated = await subtle().generateKey(ALGORITHM, true, ["sign", "verify"]);
  invariant(
    "privateKey" in generated && "publicKey" in generated,
    "INVALID_STATE",
    "Ed25519 generateKey did not return a key pair",
  );
  const publicKey = await subtle().exportKey("jwk", generated.publicKey);
  const privateKey = await subtle().exportKey("jwk", generated.privateKey);
  return { publicKey, privateKey };
}

export interface SignOptions {
  /** Milliseconds since the Unix epoch recorded in the envelope; injectable for deterministic tests. */
  readonly signedAt?: number;
}

/** Sign a verdict with an Ed25519 key pair, embedding the public key for later verification. */
export async function signVerdict(
  verdict: Verdict,
  keyPair: SigningKeyPairJwk,
  options: SignOptions = {},
): Promise<SignedVerdict> {
  const privateKey = await subtle().importKey("jwk", keyPair.privateKey, ALGORITHM, false, ["sign"]);
  const signature = await subtle().sign(ALGORITHM, privateKey, utf8(canonicalize(verdict)));
  return {
    verdict,
    algorithm: "Ed25519",
    signature: toBase64Url(new Uint8Array(signature)),
    publicKey: keyPair.publicKey,
    signedAt: options.signedAt ?? Date.now(),
  };
}

/**
 * Verify a signed verdict. Uses the supplied public key, or the one embedded in the envelope. Returns `false`
 * (never throws) when the signature does not match, so callers can branch on the result.
 */
export async function verifyVerdictSignature(signed: SignedVerdict, publicKeyJwk?: Jwk): Promise<boolean> {
  invariant(
    signed.algorithm === "Ed25519",
    "INVALID_SIGNATURE",
    `unsupported algorithm: ${signed.algorithm}`,
  );
  const jwk = publicKeyJwk ?? signed.publicKey;
  try {
    const publicKey = await subtle().importKey("jwk", jwk, ALGORITHM, false, ["verify"]);
    return await subtle().verify(
      ALGORITHM,
      publicKey,
      fromBase64Url(signed.signature),
      utf8(canonicalize(signed.verdict)),
    );
  } catch {
    return false;
  }
}

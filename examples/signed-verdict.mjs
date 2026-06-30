// Sign a verdict with Ed25519 and verify it, then show that tampering with the verdict breaks the signature.
// Run: `node examples/signed-verdict.mjs`.

import { regexEvaluator, Tribunal } from "@takk/tribunal";
import { generateSigningKeyPair, signVerdict, verifyVerdictSignature } from "@takk/tribunal/signing";

const tribunal = new Tribunal({ evaluators: [regexEvaluator({ id: "mentions-fix", pattern: /fix/ })] });
const verdict = await tribunal.tryCandidate({ id: "c1", content: "applied the fix and added a test" });

const keyPair = await generateSigningKeyPair();
const signed = await signVerdict(verdict, keyPair);
console.log(`signed verdict ${signed.verdict.id} with Ed25519`);
console.log(`signature (base64url, truncated): ${signed.signature.slice(0, 24)}...`);
console.log(`verifies with the embedded public key: ${await verifyVerdictSignature(signed)}`);

// Tamper with the sealed verdict: flip the outcome.
const tampered = { ...signed, verdict: { ...signed.verdict, outcome: "fail" } };
console.log(`verifies after tampering: ${await verifyVerdictSignature(tampered)}`);

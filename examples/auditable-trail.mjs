// Seal several signed verdicts into a tamper-evident SHA-256 hash chain, verify the chain, then tamper with one
// entry and watch verification pinpoint the break. Run: `node examples/auditable-trail.mjs`.

import { regexEvaluator, Tribunal } from "@takk/tribunal";
import { verifyChain } from "@takk/tribunal/audit";
import { generateSigningKeyPair } from "@takk/tribunal/signing";

const tribunal = new Tribunal({ evaluators: [regexEvaluator({ id: "mentions-fix", pattern: /fix/ })] });
const keyPair = await generateSigningKeyPair();

let chain;
for (const content of ["first fix", "second fix", "third fix"]) {
  const sealed = await tribunal.sealedVerdict({ id: content.replace(" ", "-"), content }, keyPair, {}, {
    ...(chain ? { chain } : {}),
  });
  chain = sealed.chain;
}

console.log(`sealed ${chain.length} verdicts into the audit chain`);
const intact = await verifyChain(chain.toArray());
console.log(`chain intact: ${intact.valid} (length ${intact.length})`);

// Tamper with the first entry's payload.
const entries = chain.toArray().map((entry) => ({ ...entry }));
entries[0] = { ...entries[0], payload: { ...entries[0].payload, tampered: true } };
const broken = await verifyChain(entries);
console.log(`after tampering entry 0: valid=${broken.valid}, brokenAt=${broken.brokenAt}, reason=${broken.reason}`);

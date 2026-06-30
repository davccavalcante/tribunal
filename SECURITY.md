# Security Policy

`@takk/tribunal` is a stable (1.0.0) library that governs the verification and
synthesis of model outputs over an injectable judge client, with a developer-defined
policy, Ed25519-signed verdicts, and a tamper-evident SHA-256 audit chain. We take
security reports seriously and aim to acknowledge each one within two business days.

## Supported versions

Each published version follows strict SemVer (see [`SPEC.md`](./SPEC.md) and
[`.github/RELEASING.md`](./.github/RELEASING.md)). Only the latest minor of the
current major receives security patches; an older major receives critical-CVE
fixes for 6 months after the next major lands.

| Package | Supported |
|---|---|
| `@takk/tribunal` | `1.0.x` (current `latest` dist-tag) |

## Reporting a vulnerability

**Please do not file public GitHub issues for security problems.** Send reports
to **davcavalcante@proton.me** (preferred) or **say@takk.ag** (Takk relay),
with the subject line beginning `[SECURITY]`.

Include, at minimum:

- Affected version (`npm ls @takk/tribunal`).
- Reproduction steps or a minimal proof-of-concept.
- Impact assessment (what an attacker can achieve).
- Any suggested mitigation.

If your report involves a vulnerability in a third-party peer dependency, please
also link the upstream advisory (CVE, GHSA, etc.) so we can coordinate the
disclosure.

PGP / signed reports are welcome but not required. If you need an out-of-band
channel, ask in the first message and we will propose one.

## Response process

1. Acknowledgement within **2 business days**.
2. Triage and severity assignment within **7 days**.
3. Fix targeted for the next release; critical issues ship as an out-of-band
   patch on the affected minor.
4. Coordinated disclosure: the reporter is credited in the changelog and
   advisory unless they request anonymity.

## Threat model in scope

Findings in any of the following are in scope:

- **Signature integrity.** Any way to make `verifyVerdictSignature` return `true`
  for a verdict that was not signed by the holder of the private key, or that was
  altered after signing, or any way to forge an Ed25519 signature over a verdict's
  canonical bytes.
- **Audit integrity.** Any way to make `verifyChain` return `valid: true` for a
  chain that was altered after sealing, any hash-chain construction that lets a
  forged entry pass, or any way to defeat the SHA-256 chaining.
- **Policy integrity.** Any way to make a verdict pass when a finding lands at or
  above the configured `failAtOrAbove` severity, any path that lets a non-finite
  score slip past the guards, or any aggregation error that under-reports a
  verdict's severity or score.
- **Tool and adapter input.** Any way to make the `tribunal_verify` tool or
  `parseVerifyInput` register an evaluator, swap the injected judge, or otherwise
  mutate the host-fixed configuration from model-supplied input, or any malformed
  tool input that bypasses validation and yields prototype pollution or an
  unbounded run.
- **Loaders.** Path traversal or any way to make the JSON loaders in
  `@takk/tribunal/node` read outside the path you pass them, or any malicious
  case, rubric, key-pair, verdict, or chain file that bypasses the loader
  validation and yields a malformed value, prototype pollution, or corrupted state.
- **Numeric integrity.** Any way to drive a numerically invalid score, weight, or
  threshold (NaN or Infinity) past the typed guards in the rubric, evaluator, or
  verdict arithmetic.
- **Supply chain.** Tarball contamination, compromised npm scope, or a published
  artifact whose provenance attestation does not match the source commit.

## Out of scope

- The security or correctness of the provider or model behind the injected judge
  client. Tribunal never speaks a provider API; you inject the model caller, and
  the safety of that endpoint and its credentials is your concern.
- The calibration or quality of a model-as-judge. A poorly-calibrated judge
  produces a poor verdict; mitigate it with panels and rubrics. That is a usage
  concern, not a vulnerability.
- The quality of the evaluators, rubric, or policy you configure. A lax policy
  passes weak outputs; the definition of "passed" is yours to set.
- Theoretical attacks against the cryptographic primitives used here (SHA-256,
  Ed25519) and the Web Crypto implementation of the host runtime; report those
  upstream.

## Supply-chain assurances

- **Zero required runtime dependencies.** The attack surface from transitive
  dependencies is eliminated. Every `@takk` sibling is an optional peer
  dependency you install explicitly.
- **Node-free core.** The core never speaks a provider API, and both the Ed25519
  signatures and the audit seal use the Web Crypto API (`globalThis.crypto.subtle`)
  rather than `node:crypto`. Only the optional `@takk/tribunal/node` loaders touch
  the Node standard library, and they only read the files you point them at.
- **Provenance.** Every release is published with `npm publish --provenance`
  (SLSA attestation by GitHub Actions). Verify with
  `npm view @takk/tribunal@<version> --json | jq .dist.attestations`.
- **Lockfile committed.** `pnpm-lock.yaml` is tracked in git for reproducible
  installs.

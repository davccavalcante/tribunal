# Privacy Notice, Tribunal

This notice describes what data `@takk/tribunal` processes when you install
and run it. Tribunal is an npm library and CLI that runs entirely inside your
own process and infrastructure. The author (David C Cavalcante) hosts no
service, sees no traffic, and collects no telemetry.

Last updated: **2026-06-30**.

---

## 1. What Tribunal is, and isn't

Tribunal is a library you install and run in your own environment. There is
**no Tribunal cloud**, no account, no sign-up. The author does not host any
endpoint that your installation talks to. Tribunal itself makes **no outbound
network calls**: it is verification logic over an injectable judge client. The
only model calls are the ones **your** injected judge makes to the providers
**you** choose, and those are governed by each provider's own terms, not by
Tribunal.

---

## 2. Data Tribunal processes (in your process)

### 2.1 Candidates, cases, and verdicts (in memory)

You pass candidates (an id, the output text, optionally where it came from and
how long it took) and call `tryCandidate` or `tryCase`. Tribunal holds in process
memory only the candidate content you supply, the rubric and policy you configure,
and the verdict it builds (the findings, severity, score, and provenance). It
holds no provider credentials; those live in the judge client you inject, never
in Tribunal.

### 2.2 What crosses the wire (via your judge)

When you use a model-as-judge, the candidate text and the rubric-scaffolded
prompt are handed to **your** injected judge client, which sends them to **your**
chosen provider. That traffic is yours: it flows from your infrastructure to the
endpoints you configured, under your keys. Tribunal neither proxies nor observes
it; it only receives the reply your judge returns. The deterministic evaluators
and the built-in heuristic judge make no network calls at all.

### 2.3 Signing keys (only if you sign verdicts)

If you sign verdicts, you generate an Ed25519 key pair with
`generateSigningKeyPair()` and hold it yourself. Tribunal signs over the verdict's
canonical bytes using the Web Crypto API and embeds only the **public** key in the
signed envelope. Your **private** key is yours to store and protect; Tribunal never
persists or transmits it.

### 2.4 File loaders (only if you use the node entry)

If you use the loaders from `@takk/tribunal/node`, Tribunal reads the JSON files
you point it at: a case, a rubric, a signing key pair, a verdict, or a saved audit
chain. It writes a key pair to disk only when you pass `--out` to the CLI `keygen`
command. The files hold only what you chose to persist.

**Mind your keys.** A key-pair file contains your private signing key; treat it as
a secret (a typical project keeps it out of the repo via `.gitignore`). A saved
verdict or audit chain contains the candidate text you judged; treat it according
to your own threat model.

### 2.5 Audit chain (only if you enable it)

If you seal signed verdicts into an `AuditChain` from `@takk/tribunal/audit`, each
verdict is appended to a tamper-evident, SHA-256 hash-chained log. The payload
carries only what you seal (by default the signed verdict). Do not place secrets
in any value you log. The chain can be sealed and verified locally; it is never
transmitted anywhere.

---

## 3. Data Tribunal does NOT collect

- **No telemetry to the author.** Tribunal makes zero outbound network calls to
  the author's infrastructure. Nothing leaves your process except the calls your
  own judge client makes to your own providers.
- **No credentials.** Provider keys live in the judge client you inject, and your
  signing private key lives with you, never in Tribunal.
- **No analytics.** No usage statistics, no error reporting, no fingerprinting.
- **No third-party SDK that phones home.** Tribunal has zero required runtime
  dependencies. Every `@takk` sibling is an optional peer you install explicitly.

---

## 4. GDPR, LGPD, and EU AI Act posture

Tribunal runs on infrastructure you control, which is precisely the property that
lets it serve operators a closed, region-locked endpoint cannot. It holds the
candidate content you pass, the rubric and policy you configure, and the verdicts
it builds, all **your** data under **your** control. Any personal data inside a
candidate is governed by your own privacy program: Tribunal neither persists nor
transmits it beyond the call your judge makes to your provider.

For operators in scope of **GDPR**, **LGPD**, or the **EU AI Act**:

- **Sovereignty**: verification runs in your process, on your infrastructure,
  with your keys; no third party sits in the middle of every verdict.
- **Minimisation**: Tribunal holds only what you submit and configure, and no
  credentials.
- **Right to erasure**: discard the in-memory state or delete the saved verdict,
  key-pair, and chain files to remove all retained state.
- **Portability**: a verdict, a signed envelope, and an audit chain are plain
  JSON, portable by construction.
- **Auditability**: the signed, hash-chained verdict trail is itself evidence for
  ISO/IEC 42001 and explainability obligations, produced and held by you.

If a candidate you verify contains personal data, that flow is governed by your
own privacy program and your providers' terms, not by Tribunal.

---

## 5. Security disclosure

See [`SECURITY.md`](./SECURITY.md) for vulnerability reports and the threat
model. The author can be reached at **davcavalcante@proton.me** (preferred) or
**say@takk.ag** (Takk relay) with the `[SECURITY]` prefix.

---

## 6. Children

Tribunal is developer infrastructure with no user-facing surface and no
features directed at children. It is not intended for direct use by children
under 13.

---

## 7. Changes to this notice

This file is versioned in git alongside the code. Material changes are announced
in [`CHANGELOG.md`](./CHANGELOG.md) and in the next release notes on GitHub.

---

## 8. Contact

- General (author): **davcavalcante@proton.me**
- Takk relay: **say@takk.ag**
- LinkedIn: <https://linkedin.com/in/hellodav>
- Security: **davcavalcante@proton.me** (or **say@takk.ag**) with the
  `[SECURITY]` prefix (see [`SECURITY.md`](./SECURITY.md)).

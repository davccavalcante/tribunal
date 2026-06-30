/**
 * The CLI command layer, written against an injectable {@link CommandIO} so every command is testable without
 * touching the filesystem or the process. The shebang entry (`./index.ts`) supplies a real IO backed by
 * `node:fs` and `process`. Commands: `verify` (run a panel over a case), `judge` (model-as-judge one candidate),
 * `keygen` (mint an Ed25519 key pair), `audit-verify` (check a sealed chain), `verdict` (render and verify one).
 *
 * Exit codes: 0 ok / pass, 2 usage or input error, 10 verdict failed, 20 broken audit chain, 21 invalid signature.
 */

import { verifyChain } from "../audit/index";
import { isTribunalError, TribunalError } from "../errors";
import { createHeuristicJudge } from "../judge/index";
import { parseCase, parseRubric } from "../parse";
import { assertSeverity } from "../severity";
import { generateSigningKeyPair, verifyVerdictSignature } from "../signing/index";
import { Tribunal } from "../tribunal/index";
import type {
  AuditEntry,
  JudgeClient,
  Jwk,
  PanelConfig,
  Quorum,
  Rubric,
  Severity,
  SignedVerdict,
  SynthesisStrategy,
  Verdict,
  VerdictPolicy,
} from "../types";
import { renderVerdict, verdictLine } from "../verdict/index";

export interface CommandIO {
  readonly argv: readonly string[];
  out(text: string): void;
  err(text: string): void;
  readText(path: string): string;
  readJson(path: string): unknown;
  writeJson(path: string, value: unknown): void;
}

export const CLI_NAME = "tribunal";
export const CLI_VERSION = "1.0.0";

export const HELP = `${CLI_NAME} ${CLI_VERSION} - governed verification and synthesis for Massive Intelligence (IM) outputs

Usage:
  ${CLI_NAME} verify <case.json> --rubric <rubric.json> [options]   Run a verifier panel over a case
  ${CLI_NAME} judge <candidate.txt> --rubric <rubric.json>          Judge one candidate against a rubric
  ${CLI_NAME} keygen [--out <keypair.json>]                         Generate an Ed25519 signing key pair
  ${CLI_NAME} audit-verify <chain.json>                             Verify a tamper-evident audit chain
  ${CLI_NAME} verdict <verdict.json> [--pubkey <key.json>]          Render a verdict and verify its signature

Options:
  --judges <n>          Number of verifier judges in the panel (default 3)
  --quorum <q>          majority | unanimous | any | <n> (default majority)
  --fail-at <severity>  info|low|minor|moderate|major|critical|blocker (default major)
  --min-score <n>       Minimum aggregate score in [0,1] to pass
  --strategy <s>        best-passing | highest-score | unanimous-pass (default best-passing)
  -h, --help            Show this help
  -v, --version         Show the version`;

interface ParsedArgs {
  readonly positionals: readonly string[];
  readonly options: ReadonlyMap<string, string | true>;
}

function parseArgs(args: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const options = new Map<string, string | true>();
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === undefined) {
      continue;
    }
    if (token.startsWith("--")) {
      const body = token.slice(2);
      const equals = body.indexOf("=");
      if (equals !== -1) {
        options.set(body.slice(0, equals), body.slice(equals + 1));
        continue;
      }
      const next = args[index + 1];
      if (next !== undefined && !next.startsWith("-")) {
        options.set(body, next);
        index += 1;
      } else {
        options.set(body, true);
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, options };
}

function optionString(options: ReadonlyMap<string, string | true>, key: string): string | undefined {
  const value = options.get(key);
  return typeof value === "string" ? value : undefined;
}

function parseQuorum(value: string | undefined): Quorum {
  if (value === undefined || value === "majority") {
    return "majority";
  }
  if (value === "unanimous" || value === "any") {
    return value;
  }
  const count = Number(value);
  if (Number.isInteger(count) && count > 0) {
    return { atLeast: count };
  }
  throw new TribunalError("INVALID_PANEL", `invalid quorum: ${value}`);
}

function parseStrategy(value: string | undefined): SynthesisStrategy {
  if (value === undefined || value === "best-passing") {
    return "best-passing";
  }
  if (value === "highest-score" || value === "unanimous-pass") {
    return value;
  }
  throw new TribunalError("INVALID_CONFIG", `invalid strategy: ${value}`);
}

function buildPolicy(options: ReadonlyMap<string, string | true>): VerdictPolicy {
  const failAtRaw = optionString(options, "fail-at") ?? "major";
  assertSeverity(failAtRaw);
  const failAtOrAbove: Severity = failAtRaw;
  const minScoreRaw = optionString(options, "min-score");
  if (minScoreRaw === undefined) {
    return { failAtOrAbove };
  }
  const minScore = Number(minScoreRaw);
  if (!Number.isFinite(minScore)) {
    throw new TribunalError("NUMERIC", `invalid min-score: ${minScoreRaw}`);
  }
  return { failAtOrAbove, minScore };
}

function buildJudges(count: number, rubric: Rubric): PanelConfig {
  const judges: JudgeClient[] = [];
  for (let index = 0; index < count; index += 1) {
    judges.push(createHeuristicJudge({ id: `verifier-${index + 1}` }));
  }
  return { judges, rubric };
}

async function cmdVerify(io: CommandIO, args: readonly string[]): Promise<number> {
  const { positionals, options } = parseArgs(args);
  const casePath = positionals[0];
  const rubricPath = optionString(options, "rubric");
  if (casePath === undefined || rubricPath === undefined) {
    io.err("usage: tribunal verify <case.json> --rubric <rubric.json>");
    return 2;
  }
  const verificationCase = parseCase(io.readJson(casePath));
  const rubric = parseRubric(io.readJson(rubricPath));
  const judgeCountRaw = optionString(options, "judges");
  const judgeCount = judgeCountRaw === undefined ? 3 : Number(judgeCountRaw);
  if (!Number.isInteger(judgeCount) || judgeCount < 1) {
    throw new TribunalError("INVALID_PANEL", `invalid judges count: ${judgeCountRaw ?? ""}`);
  }
  const quorum = parseQuorum(optionString(options, "quorum"));
  const policy = buildPolicy(options);
  const strategy = parseStrategy(optionString(options, "strategy"));

  const panelBase = buildJudges(judgeCount, rubric);
  const panel: PanelConfig = { judges: panelBase.judges, rubric, quorum };
  const tribunal = new Tribunal({ panel, policy });
  const { verdicts, synthesis } = await tribunal.tryCase(verificationCase, { strategy });

  for (const verdict of verdicts) {
    io.out(verdictLine(verdict));
  }
  io.out("");
  io.out(`synthesis (${synthesis.strategy}): ${synthesis.outcome}`);
  io.out(`  ${synthesis.rationale}`);
  if (synthesis.chosen !== null) {
    io.out(`  chosen: ${synthesis.chosen}`);
  }
  return synthesis.outcome === "pass" ? 0 : 10;
}

async function cmdJudge(io: CommandIO, args: readonly string[]): Promise<number> {
  const { positionals, options } = parseArgs(args);
  const candidatePath = positionals[0];
  const rubricPath = optionString(options, "rubric");
  if (candidatePath === undefined || rubricPath === undefined) {
    io.err("usage: tribunal judge <candidate.txt> --rubric <rubric.json>");
    return 2;
  }
  const content = io.readText(candidatePath);
  const rubric = parseRubric(io.readJson(rubricPath));
  const judge = createHeuristicJudge();
  const reply = await judge.judge({ candidate: content, rubric });
  io.out(`${reply.passed ? "PASS" : "FAIL"} score=${reply.score}`);
  io.out(reply.rationale);
  for (const criterion of reply.criteria ?? []) {
    io.out(`  - [${criterion.passed ? "pass" : "fail"}] ${criterion.criterion}: ${criterion.score}`);
  }
  return reply.passed ? 0 : 10;
}

async function cmdKeygen(io: CommandIO, args: readonly string[]): Promise<number> {
  const { options } = parseArgs(args);
  const keyPair = await generateSigningKeyPair();
  const out = optionString(options, "out");
  if (out !== undefined) {
    io.writeJson(out, keyPair);
    io.out(`wrote Ed25519 key pair to ${out}`);
  } else {
    io.out(JSON.stringify(keyPair, null, 2));
  }
  return 0;
}

async function cmdAuditVerify(io: CommandIO, args: readonly string[]): Promise<number> {
  const { positionals } = parseArgs(args);
  const chainPath = positionals[0];
  if (chainPath === undefined) {
    io.err("usage: tribunal audit-verify <chain.json>");
    return 2;
  }
  const raw = io.readJson(chainPath);
  if (!Array.isArray(raw)) {
    throw new TribunalError("INVALID_STATE", "an audit chain file must be a JSON array of entries");
  }
  const result = await verifyChain(raw as AuditEntry[]);
  if (result.valid) {
    io.out(`audit chain intact (${result.length} entr${result.length === 1 ? "y" : "ies"})`);
    return 0;
  }
  io.err(`audit chain broken at index ${result.brokenAt ?? -1}: ${result.reason ?? "unknown"}`);
  return 20;
}

async function cmdVerdict(io: CommandIO, args: readonly string[]): Promise<number> {
  const { positionals, options } = parseArgs(args);
  const verdictPath = positionals[0];
  if (verdictPath === undefined) {
    io.err("usage: tribunal verdict <verdict.json> [--pubkey <key.json>]");
    return 2;
  }
  const raw = io.readJson(verdictPath);
  if (raw === null || typeof raw !== "object") {
    throw new TribunalError("INVALID_VERDICT", "a verdict file must be an object");
  }
  const record = raw as Record<string, unknown>;
  const isSigned = record["signature"] !== undefined && record["verdict"] !== undefined;
  if (!isSigned) {
    io.out(renderVerdict(raw as unknown as Verdict));
    return 0;
  }
  const signed = raw as unknown as SignedVerdict;
  io.out(renderVerdict(signed.verdict));
  const pubkeyPath = optionString(options, "pubkey");
  const publicKey = pubkeyPath !== undefined ? (io.readJson(pubkeyPath) as Jwk) : undefined;
  const ok = await verifyVerdictSignature(signed, publicKey);
  io.out(`signature: ${ok ? "valid" : "INVALID"} (${signed.algorithm})`);
  return ok ? 0 : 21;
}

/** Dispatch a single CLI invocation and return its process exit code. */
export async function run(io: CommandIO): Promise<number> {
  const command = io.argv[0];
  if (command === undefined || command === "--help" || command === "-h") {
    io.out(HELP);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    io.out(CLI_VERSION);
    return 0;
  }
  const rest = io.argv.slice(1);
  try {
    switch (command) {
      case "verify":
        return await cmdVerify(io, rest);
      case "judge":
        return await cmdJudge(io, rest);
      case "keygen":
        return await cmdKeygen(io, rest);
      case "audit-verify":
        return await cmdAuditVerify(io, rest);
      case "verdict":
        return await cmdVerdict(io, rest);
      default:
        io.err(`unknown command: ${command}`);
        io.out(HELP);
        return 2;
    }
  } catch (error) {
    const message = isTribunalError(error)
      ? `${error.code}: ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error);
    io.err(`error: ${message}`);
    return 2;
  }
}

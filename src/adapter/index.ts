/**
 * Framework-agnostic adapters. `judgeClientFromChat` and `judgeClientFromVercel` wrap an OpenAI-compatible chat
 * call or a Vercel AI SDK text generation into a {@link JudgeClient}, so migrating a real model into Tribunal
 * costs a couple of lines. `createVerifyTool` exposes Tribunal as an MCP / tool-calling tool named
 * `tribunal_verify`, so any agent can call verification as a service. Tribunal never imports a provider SDK; the
 * caller supplies the transport.
 */

import { canonicalize } from "../canonical";
import { invariant } from "../errors";
import { clampUnit } from "../numeric";
import { composeVerifierSystem } from "../roles/index";
import { scoreRubric, summarizeRubric } from "../rubric/index";
import type { Tribunal, TryOptions } from "../tribunal/index";
import type {
  Candidate,
  EvaluationContext,
  JudgeClient,
  JudgeCriterionScore,
  JudgeReply,
  JudgeRequest,
  Rubric,
  Verdict,
} from "../types";
import { asCandidateId, asJudgeId } from "../types";

// --- Prompt construction and reply parsing -----------------------------------------------------------------

const REPLY_INSTRUCTION =
  'Reply with strict JSON only: {"score": number in [0,1], "passed": boolean, "rationale": string, "criteria": [{"criterion": string, "score": number, "passed": boolean}]}.';

/** Build the system and user messages a real model needs to act as a Verifier for a judge request. */
export function buildJudgePrompt(request: JudgeRequest): { readonly system: string; readonly user: string } {
  const system = composeVerifierSystem(summarizeRubric(request.rubric));
  const parts: string[] = [];
  if (request.prompt !== undefined && request.prompt.length > 0) {
    parts.push(`Task:\n${request.prompt}`);
  }
  parts.push(`Candidate answer:\n${request.candidate}`);
  parts.push(REPLY_INSTRUCTION);
  return { system, user: parts.join("\n\n") };
}

function extractJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  invariant(start !== -1 && end > start, "INVALID_STATE", "judge reply did not contain a JSON object");
  return JSON.parse(text.slice(start, end + 1));
}

/** Parse a model's textual reply into a {@link JudgeReply}, recovering per-criterion scores when present. */
export function parseJudgeReply(text: string, rubric: Rubric): JudgeReply {
  let parsed: unknown;
  try {
    parsed = extractJsonObject(text);
  } catch {
    return { score: 0, passed: false, rationale: "judge reply was not parseable JSON" };
  }
  const record = parsed as Record<string, unknown>;

  const rawCriteria = Array.isArray(record["criteria"]) ? (record["criteria"] as unknown[]) : [];
  const criteria: JudgeCriterionScore[] = [];
  const scores: Record<string, number> = {};
  for (const item of rawCriteria) {
    if (item === null || typeof item !== "object") {
      continue;
    }
    const entry = item as Record<string, unknown>;
    const id = entry["criterion"];
    const value = entry["score"];
    if (typeof id === "string" && typeof value === "number") {
      const score = clampUnit(value);
      scores[id] = score;
      criteria.push({ criterion: id, score, passed: entry["passed"] === true });
    }
  }

  const rationale = typeof record["rationale"] === "string" ? record["rationale"] : "no rationale provided";

  if (criteria.length === rubric.criteria.length && criteria.length > 0) {
    const scored = scoreRubric(rubric, scores);
    return { score: scored.score, passed: scored.passed, rationale, criteria };
  }

  const topScore = typeof record["score"] === "number" ? clampUnit(record["score"]) : 0;
  const passed = typeof record["passed"] === "boolean" ? record["passed"] : topScore >= rubric.passThreshold;
  return {
    score: topScore,
    passed,
    rationale,
    ...(criteria.length > 0 ? { criteria } : {}),
  };
}

// --- Chat and Vercel adapters ------------------------------------------------------------------------------

export interface ChatMessage {
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
}

/** An OpenAI-compatible chat call: takes messages, returns the assistant's text. */
export type ChatComplete = (messages: readonly ChatMessage[]) => Promise<string>;

export interface ChatJudgeOptions {
  readonly chat: ChatComplete;
  readonly id?: string;
}

/** Wrap an OpenAI-compatible chat call into a {@link JudgeClient}. */
export function judgeClientFromChat(options: ChatJudgeOptions): JudgeClient {
  const id = asJudgeId(options.id ?? "chat-judge");
  return {
    id,
    async judge(request: JudgeRequest): Promise<JudgeReply> {
      const { system, user } = buildJudgePrompt(request);
      const text = await options.chat([
        { role: "system", content: system },
        { role: "user", content: user },
      ]);
      return parseJudgeReply(text, request.rubric);
    },
  };
}

/** A Vercel AI SDK style text generation: `generateText`-shaped, kept SDK-version agnostic. */
export type VercelGenerateText = (args: { readonly system: string; readonly prompt: string }) => Promise<{
  readonly text: string;
}>;

export interface VercelJudgeOptions {
  readonly generateText: VercelGenerateText;
  readonly id?: string;
}

/** Wrap a Vercel AI SDK `generateText`-shaped call into a {@link JudgeClient}. */
export function judgeClientFromVercel(options: VercelJudgeOptions): JudgeClient {
  const id = asJudgeId(options.id ?? "vercel-judge");
  return {
    id,
    async judge(request: JudgeRequest): Promise<JudgeReply> {
      const { system, user } = buildJudgePrompt(request);
      const result = await options.generateText({ system, prompt: user });
      return parseJudgeReply(result.text, request.rubric);
    },
  };
}

// --- Tool / MCP descriptor ---------------------------------------------------------------------------------

/** Deep-convert a value into plain JSON (sorted keys, no `undefined`) for tool output. */
export function toJsonSafe(value: unknown): unknown {
  return JSON.parse(canonicalize(value));
}

export interface VerifyToolInput {
  readonly candidate: string;
  readonly prompt?: string;
  readonly expected?: string;
  readonly candidateId?: string;
}

/** Validate and normalize raw tool input into a {@link VerifyToolInput}. */
export function parseVerifyInput(raw: unknown): VerifyToolInput {
  invariant(raw !== null && typeof raw === "object", "INVALID_CONFIG", "tool input must be an object");
  const record = raw as Record<string, unknown>;
  const candidate = record["candidate"];
  invariant(
    typeof candidate === "string" && candidate.length > 0,
    "INVALID_CANDIDATE",
    "tool input needs a non-empty 'candidate' string",
  );
  const prompt = record["prompt"];
  const expected = record["expected"];
  const candidateId = record["candidateId"];
  return {
    candidate,
    ...(typeof prompt === "string" ? { prompt } : {}),
    ...(typeof expected === "string" ? { expected } : {}),
    ...(typeof candidateId === "string" ? { candidateId } : {}),
  };
}

export interface ToolDescriptor<Input, Output> {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
  handler(input: Input): Promise<Output>;
}

const VERIFY_TOOL_PARAMETERS: Readonly<Record<string, unknown>> = {
  type: "object",
  required: ["candidate"],
  properties: {
    candidate: { type: "string", description: "The model output to verify." },
    prompt: { type: "string", description: "The original task the candidate answers." },
    expected: { type: "string", description: "An expected answer for exact-match evaluators." },
    candidateId: { type: "string", description: "An optional id for the candidate." },
  },
};

/** Expose a Tribunal as the `tribunal_verify` tool, runnable by any agent or MCP client. */
export function createVerifyTool(
  tribunal: Tribunal,
  defaults: TryOptions = {},
): ToolDescriptor<unknown, unknown> {
  return {
    name: "tribunal_verify",
    description:
      "Verify a model output against configured evaluators and a panel, returning a governed, auditable verdict.",
    parameters: VERIFY_TOOL_PARAMETERS,
    async handler(input: unknown): Promise<unknown> {
      const parsed = parseVerifyInput(input);
      const candidate: Candidate = {
        id: asCandidateId(parsed.candidateId ?? "candidate"),
        content: parsed.candidate,
      };
      const context: EvaluationContext = {
        ...(parsed.prompt !== undefined ? { prompt: parsed.prompt } : {}),
        ...(parsed.expected !== undefined ? { expected: parsed.expected } : {}),
      };
      const verdict: Verdict = await tribunal.tryCandidate(candidate, context, defaults);
      return toJsonSafe(verdict);
    },
  };
}

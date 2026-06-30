/**
 * Mixture-of-agents cross-verification. A panel runs several judges over the same candidate concurrently and
 * folds their votes into one decision under a configurable quorum, the opposite of a single opaque verifier.
 * Diverse judges (different rubrics, different underlying models) catch failure modes a single judge misses.
 */

import { invariant } from "../errors";
import { clampUnit, mean, round } from "../numeric";
import type {
  Candidate,
  EvaluationContext,
  JudgeRequest,
  PanelConfig,
  PanelResult,
  PanelVote,
  Quorum,
} from "../types";

/** How many judges must pass for the given quorum and panel size. */
export function quorumNeeded(quorum: Quorum, count: number): number {
  if (count <= 0) {
    return 0;
  }
  if (quorum === "any") {
    return 1;
  }
  if (quorum === "unanimous") {
    return count;
  }
  if (quorum === "majority") {
    return Math.floor(count / 2) + 1;
  }
  invariant(
    Number.isInteger(quorum.atLeast) && quorum.atLeast > 0,
    "INVALID_PANEL",
    "quorum.atLeast must be a positive integer",
    { atLeast: quorum.atLeast },
  );
  return Math.min(quorum.atLeast, count);
}

/** Run every judge in the panel over the candidate and aggregate the votes under the panel's quorum. */
export async function deliberatePanel(
  candidate: Candidate,
  panel: PanelConfig,
  context: EvaluationContext = {},
): Promise<PanelResult> {
  invariant(panel.judges.length > 0, "INVALID_PANEL", "a panel needs at least one judge");
  const quorum: Quorum = panel.quorum ?? "majority";
  const prompt = context.prompt;
  const request: JudgeRequest = {
    candidate: candidate.content,
    rubric: panel.rubric,
    ...(prompt !== undefined ? { prompt } : {}),
  };

  const replies = await Promise.all(panel.judges.map((judge) => judge.judge(request)));
  const votes: PanelVote[] = panel.judges.map((judge, index) => {
    const reply = replies[index];
    invariant(reply !== undefined, "INVALID_STATE", "missing judge reply");
    return { judge: judge.id, reply, passed: reply.passed };
  });

  const passes = votes.filter((vote) => vote.passed).length;
  const needed = quorumNeeded(quorum, votes.length);
  const meanScore = round(mean(votes.map((vote) => clampUnit(vote.reply.score))));
  const agreeing = Math.max(passes, votes.length - passes);
  return {
    votes,
    passes,
    needed,
    passed: passes >= needed,
    meanScore,
    agreement: round(agreeing / votes.length),
  };
}

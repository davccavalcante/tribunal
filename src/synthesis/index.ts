/**
 * Governed synthesis with provenance. Given several candidate answers and their verdicts, synthesis selects the
 * final answer under an explicit strategy and records every candidate it considered, so the choice is traceable.
 * It never invents content: the chosen answer is always one of the candidates Tribunal actually judged.
 */

import { invariant } from "../errors";
import { compareSeverity } from "../severity";
import type {
  Candidate,
  SynthesisCandidateRecord,
  SynthesisResult,
  SynthesisStrategy,
  Verdict,
  VerdictOutcome,
} from "../types";

export interface SynthesisOptions {
  readonly strategy?: SynthesisStrategy;
}

interface Pair {
  readonly candidate: Candidate;
  readonly verdict: Verdict;
}

function pickByScore(pairs: readonly Pair[]): Pair | null {
  let best: Pair | null = null;
  for (const pair of pairs) {
    if (best === null) {
      best = pair;
      continue;
    }
    if (pair.verdict.score > best.verdict.score) {
      best = pair;
    } else if (
      pair.verdict.score === best.verdict.score &&
      compareSeverity(pair.verdict.severity, best.verdict.severity) < 0
    ) {
      best = pair;
    }
  }
  return best;
}

/** Select a final answer from judged candidates under the chosen strategy, recording all considered. */
export function governedSynthesis(
  candidates: readonly Candidate[],
  verdicts: readonly Verdict[],
  options: SynthesisOptions = {},
): SynthesisResult {
  const strategy: SynthesisStrategy = options.strategy ?? "best-passing";
  invariant(candidates.length > 0, "INVALID_STATE", "synthesis needs at least one candidate");

  const verdictByCandidate = new Map<string, Verdict>();
  for (const verdict of verdicts) {
    verdictByCandidate.set(verdict.candidate, verdict);
  }

  const pairs: Pair[] = candidates.map((candidate) => {
    const verdict = verdictByCandidate.get(candidate.id);
    invariant(verdict !== undefined, "INVALID_STATE", `no verdict for candidate ${candidate.id}`);
    return { candidate, verdict };
  });

  const considered: SynthesisCandidateRecord[] = pairs.map((pair) => ({
    candidate: pair.candidate.id,
    outcome: pair.verdict.outcome,
    score: pair.verdict.score,
    severity: pair.verdict.severity,
  }));

  const passing = pairs.filter((pair) => pair.verdict.outcome === "pass");

  let chosen: Pair | null;
  let outcome: VerdictOutcome;
  let rationale: string;

  switch (strategy) {
    case "highest-score": {
      chosen = pickByScore(pairs);
      outcome = chosen ? chosen.verdict.outcome : "inconclusive";
      rationale = chosen
        ? `chose highest-scoring candidate ${chosen.candidate.id} (score ${chosen.verdict.score})`
        : "no candidates to choose from";
      break;
    }
    case "unanimous-pass": {
      const allPass = pairs.length > 0 && passing.length === pairs.length;
      chosen = allPass ? pickByScore(passing) : null;
      outcome = allPass ? "pass" : "fail";
      rationale = allPass
        ? `all ${pairs.length} candidates passed; chose ${chosen?.candidate.id}`
        : `not unanimous: ${passing.length}/${pairs.length} candidates passed`;
      break;
    }
    default: {
      chosen = pickByScore(passing);
      if (chosen) {
        outcome = "pass";
        rationale = `chose best passing candidate ${chosen.candidate.id} (score ${chosen.verdict.score})`;
      } else {
        outcome = considered.some((record) => record.outcome === "fail") ? "fail" : "inconclusive";
        rationale = "no candidate passed its verdict";
      }
      break;
    }
  }

  return {
    strategy,
    chosen: chosen ? chosen.candidate.id : null,
    content: chosen ? chosen.candidate.content : null,
    outcome,
    rationale,
    considered,
  };
}

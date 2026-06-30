/**
 * The governed verdict. `buildVerdict` folds the evaluations and an optional panel result into a single outcome
 * under a developer-defined policy: the developer chooses the severity that fails a verdict and, optionally, a
 * minimum aggregate score. The verdict carries its findings, an aggregate severity (the worst finding), an
 * aggregate score, and the provenance of which evaluators and judges contributed, so it is fully auditable.
 */

import { clampUnit, mean, round } from "../numeric";
import { isAtLeast, maxSeverity } from "../severity";
import type {
  Candidate,
  CaseId,
  Evaluation,
  EvaluatorId,
  Finding,
  JudgeId,
  PanelResult,
  Provenance,
  Verdict,
  VerdictOutcome,
  VerdictPolicy,
} from "../types";
import { asVerdictId } from "../types";

/** The default policy: any finding at or above `major` severity fails the verdict. */
export const DEFAULT_POLICY: VerdictPolicy = { failAtOrAbove: "major" };

export interface BuildVerdictInput {
  readonly caseId: CaseId;
  readonly candidate: Candidate;
  readonly evaluations: readonly Evaluation[];
  readonly issuedAt: number;
  readonly policy?: VerdictPolicy;
  readonly panel?: PanelResult;
  readonly id?: string;
}

function panelFinding(panel: PanelResult, failSeverity: VerdictPolicy["failAtOrAbove"]): Finding {
  return {
    source: "panel",
    kind: "panel",
    severity: panel.passed ? "info" : failSeverity,
    passed: panel.passed,
    reason: `panel quorum ${panel.passes}/${panel.needed} judges passed (mean score ${panel.meanScore}, agreement ${panel.agreement})`,
  };
}

/** Combine evaluations and an optional panel result into one governed, auditable verdict. */
export function buildVerdict(input: BuildVerdictInput): Verdict {
  const policy = input.policy ?? DEFAULT_POLICY;

  const findings: Finding[] = input.evaluations.map((evaluation) => ({
    source: evaluation.evaluator,
    kind: evaluation.kind,
    severity: evaluation.severity,
    passed: evaluation.passed,
    reason: evaluation.reason,
  }));
  if (input.panel !== undefined) {
    findings.push(panelFinding(input.panel, policy.failAtOrAbove));
  }

  const severity = maxSeverity(findings.map((finding) => finding.severity));

  const scores = input.evaluations.map((evaluation) => clampUnit(evaluation.score));
  if (input.panel !== undefined) {
    scores.push(clampUnit(input.panel.meanScore));
  }
  const score = round(mean(scores));

  let outcome: VerdictOutcome;
  if (findings.length === 0) {
    outcome = "inconclusive";
  } else {
    const failedBySeverity = findings.some(
      (finding) => !finding.passed && isAtLeast(finding.severity, policy.failAtOrAbove),
    );
    const failedByScore = policy.minScore !== undefined && score < policy.minScore;
    outcome = failedBySeverity || failedByScore ? "fail" : "pass";
  }

  const evaluators: EvaluatorId[] = input.evaluations.map((evaluation) => evaluation.evaluator);
  const judges: JudgeId[] = input.panel !== undefined ? input.panel.votes.map((vote) => vote.judge) : [];
  const provenance: Provenance = {
    evaluators,
    judges,
    contributors: new Set<string>([...evaluators, ...judges]).size,
  };

  return {
    id: asVerdictId(input.id ?? `verdict:${input.candidate.id}`),
    case: input.caseId,
    candidate: input.candidate.id,
    outcome,
    severity,
    score,
    findings,
    provenance,
    policy,
    issuedAt: input.issuedAt,
    ...(input.panel !== undefined ? { panel: input.panel } : {}),
  };
}

/** A one-line summary of a verdict for logs and CLI output. */
export function verdictLine(verdict: Verdict): string {
  return `${verdict.outcome.toUpperCase()} severity=${verdict.severity} score=${verdict.score} candidate=${verdict.candidate}`;
}

/** A multi-line, human-readable rendering of a verdict and its findings. */
export function renderVerdict(verdict: Verdict): string {
  const lines: string[] = [
    `Verdict ${verdict.id}`,
    `  case:      ${verdict.case}`,
    `  candidate: ${verdict.candidate}`,
    `  outcome:   ${verdict.outcome} (severity ${verdict.severity}, score ${verdict.score})`,
    `  policy:    fail at or above ${verdict.policy.failAtOrAbove}${verdict.policy.minScore !== undefined ? `, min score ${verdict.policy.minScore}` : ""}`,
    `  findings:`,
  ];
  for (const finding of verdict.findings) {
    lines.push(
      `    - [${finding.passed ? "pass" : finding.severity}] ${finding.source} (${finding.kind}): ${finding.reason}`,
    );
  }
  lines.push(`  provenance: ${verdict.provenance.contributors} contributor(s)`);
  return lines.join("\n");
}

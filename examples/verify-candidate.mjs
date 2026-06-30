// Verify one candidate output against deterministic evaluators plus a model-as-judge panel, then print the
// governed verdict, its findings, and its provenance. Run against the built dist: `node examples/verify-candidate.mjs`.

import { createHeuristicJudge, defineRubric, regexEvaluator, schemaEvaluator, Tribunal } from "@takk/tribunal";
import { renderVerdict } from "@takk/tribunal/verdict";

const rubric = defineRubric({
  id: "answer-quality",
  passThreshold: 0.6,
  criteria: [
    { id: "addresses-task", description: "addresses the task", weight: 2, mustInclude: ["refund"] },
    { id: "no-placeholder", description: "no leftover placeholder", weight: 1, mustAvoid: ["todo", "tbd"] },
  ],
});

const tribunal = new Tribunal({
  evaluators: [
    schemaEvaluator({ schema: { type: "object", required: ["action"] }, failSeverity: "critical" }),
    regexEvaluator({ id: "mentions-amount", pattern: /\$\d+/, failSeverity: "major" }),
  ],
  panel: {
    rubric,
    quorum: "majority",
    judges: [createHeuristicJudge({ id: "verifier-1" }), createHeuristicJudge({ id: "verifier-2" })],
  },
  policy: { failAtOrAbove: "major", minScore: 0.5 },
});

const candidate = {
  id: "agent-output-1",
  content: '{"action":"refund","note":"issue a refund of $42 to the customer"}',
  producedBy: { provider: "anthropic", model: "claude-work", role: "worker" },
  latencyMs: 820,
};

const verdict = await tribunal.tryCandidate(candidate, { prompt: "Decide how to resolve the ticket." });
console.log(renderVerdict(verdict));
console.log(`\naggregate score: ${verdict.score}, panel agreement: ${verdict.panel?.agreement}`);

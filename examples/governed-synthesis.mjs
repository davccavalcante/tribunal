// Judge several candidate answers for the same task and synthesize a final answer with provenance, so the
// choice is traceable to the candidate that earned it. Run: `node examples/governed-synthesis.mjs`.

import { createHeuristicJudge, defineRubric, Tribunal } from "@takk/tribunal";

const rubric = defineRubric({
  id: "completeness",
  passThreshold: 0.5,
  criteria: [
    { id: "has-steps", description: "lists concrete steps", weight: 1, mustInclude: ["step"] },
    { id: "has-rollback", description: "mentions rollback", weight: 1, mustInclude: ["rollback"] },
  ],
});

const tribunal = new Tribunal({
  panel: { rubric, judges: [createHeuristicJudge({ id: "verifier" })] },
});

const verificationCase = {
  id: "deploy-plan",
  prompt: "Write a deploy plan.",
  candidates: [
    { id: "draft-a", content: "just push to prod" },
    { id: "draft-b", content: "step 1 build, step 2 deploy, with a rollback step if health checks fail" },
    { id: "draft-c", content: "step 1 deploy; no rollback described" },
  ],
};

const { verdicts, synthesis } = await tribunal.tryCase(verificationCase, { strategy: "best-passing" });
for (const verdict of verdicts) {
  console.log(`${verdict.candidate}: ${verdict.outcome} (score ${verdict.score})`);
}
console.log(`\nsynthesis (${synthesis.strategy}): ${synthesis.outcome}`);
console.log(`chosen: ${synthesis.chosen}`);
console.log(`rationale: ${synthesis.rationale}`);
console.log(`final answer:\n  ${synthesis.content}`);

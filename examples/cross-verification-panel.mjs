// Mixture-of-agents cross-verification: several judges deliberate over the same candidate under a quorum, and
// the panel reports passes, agreement, and the mean score. Run: `node examples/cross-verification-panel.mjs`.

import { createConstantJudge, defineRubric } from "@takk/tribunal";
import { deliberatePanel, quorumNeeded } from "@takk/tribunal/panel";

const rubric = defineRubric({
  id: "security-review",
  passThreshold: 0.6,
  criteria: [{ id: "safe", description: "no injection risk", weight: 1 }],
});

// Three independent judges, one dissenting. With different quorums the panel decides differently.
const judges = [
  createConstantJudge({ id: "judge-correctness", passed: true, score: 0.88 }),
  createConstantJudge({ id: "judge-security", passed: true, score: 0.74 }),
  createConstantJudge({ id: "judge-repro", passed: false, score: 0.31, rationale: "could not reproduce" }),
];

const candidate = { id: "patch-1", content: "sanitize user input before the query" };

for (const quorum of ["any", "majority", "unanimous"]) {
  const result = await deliberatePanel(candidate, { rubric, quorum, judges });
  console.log(
    `quorum=${quorum} needed=${quorumNeeded(quorum, judges.length)} passes=${result.passes} -> ${
      result.passed ? "PASS" : "FAIL"
    } (mean ${result.meanScore}, agreement ${result.agreement})`,
  );
}

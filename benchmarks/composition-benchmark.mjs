// Composition benchmark. A deterministic, reproducible MECHANISM demonstration, NOT a claim about any model's
// quality. It runs the real Tribunal panel (deliberatePanel + majority quorum) over a controlled error model
// with known ground truth and measures how cross-verification changes accuracy.
//
// Result: a majority panel of judges whose errors are INDEPENDENT beats a single judge (the Condorcet jury
// effect); the same panel over CORRELATED errors adds nothing (the honest limit, a panel of clones cannot
// outvote its own shared mistake). Seeded, so the numbers reproduce identically on Node 20, 22, and 24.
//
// Run against the built dist: `node benchmarks/composition-benchmark.mjs`.

import { createConstantJudge, defineRubric } from "@takk/tribunal";
import { deliberatePanel } from "@takk/tribunal/panel";

const TRIALS = 4000;
const JUDGE_ERROR = 0.3; // each judge is correct 70% of the time
const SEED = 0x7a1b; // fixed seed for reproducibility

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rubric = defineRubric({ id: "bench", passThreshold: 0.5, criteria: [{ id: "ok", description: "ok", weight: 1 }] });
const candidate = { id: "bench-candidate", content: "x" };

function judgesFromDecisions(decisions) {
  return decisions.map((decision, index) =>
    createConstantJudge({ id: `judge-${index}`, passed: decision, score: decision ? 0.8 : 0.2 }),
  );
}

async function run(label, judgeCount, correlated) {
  const rng = mulberry32(SEED);
  let singleCorrect = 0;
  let panelCorrect = 0;
  for (let trial = 0; trial < TRIALS; trial += 1) {
    const truth = trial % 2 === 0;
    const decisions = [];
    if (correlated) {
      const correct = rng() >= JUDGE_ERROR;
      const shared = correct ? truth : !truth;
      for (let k = 0; k < judgeCount; k += 1) {
        decisions.push(shared);
      }
    } else {
      for (let k = 0; k < judgeCount; k += 1) {
        const correct = rng() >= JUDGE_ERROR;
        decisions.push(correct ? truth : !truth);
      }
    }
    if (decisions[0] === truth) {
      singleCorrect += 1;
    }
    const result = await deliberatePanel(candidate, { rubric, quorum: "majority", judges: judgesFromDecisions(decisions) });
    if (result.passed === truth) {
      panelCorrect += 1;
    }
  }
  const single = singleCorrect / TRIALS;
  const panel = panelCorrect / TRIALS;
  const errorBefore = 1 - single;
  const errorAfter = 1 - panel;
  const reduction = errorBefore === 0 ? 0 : (errorBefore - errorAfter) / errorBefore;
  console.log(
    `${label.padEnd(34)} single ${(single * 100).toFixed(1)}%  panel ${(panel * 100).toFixed(1)}%  ` +
      `error cut ${(reduction * 100).toFixed(1)}%`,
  );
}

console.log(`Composition benchmark: ${TRIALS} trials, judge error ${JUDGE_ERROR * 100}%, majority quorum\n`);
await run("independent errors, 5 judges", 5, false);
await run("independent errors, 7 judges", 7, false);
await run("correlated errors, 5 judges", 5, true);
console.log("\nMechanism demonstration only. Real judges are neither perfectly independent nor identically reliable.");

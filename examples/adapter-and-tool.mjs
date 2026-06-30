// Wrap an OpenAI-compatible chat call as a judge, and expose Tribunal as the `tribunal_verify` tool any
// agent or MCP client can call. The chat function here is a stub; swap in a real provider call. Run:
// `node examples/adapter-and-tool.mjs`.

import { defineRubric, Tribunal } from "@takk/tribunal";
import { createVerifyTool, judgeClientFromChat } from "@takk/tribunal/adapter";

const rubric = defineRubric({
  id: "factuality",
  passThreshold: 0.6,
  criteria: [{ id: "grounded", description: "claims are grounded", weight: 1 }],
});

// A stub chat call. In production this is an OpenAI-compatible request to any provider.
const chatJudge = judgeClientFromChat({
  id: "gpt-judge",
  chat: async (messages) => {
    const candidate = messages.at(-1)?.content ?? "";
    const grounded = candidate.includes("source:");
    return JSON.stringify({
      score: grounded ? 0.9 : 0.3,
      passed: grounded,
      rationale: grounded ? "cites a source" : "no source cited",
    });
  },
});

const tribunal = new Tribunal({ panel: { rubric, judges: [chatJudge] } });

const tool = createVerifyTool(tribunal);
console.log(`tool: ${tool.name}`);

const grounded = await tool.handler({ candidate: "The capital is Paris. source: atlas" });
console.log(`grounded answer -> ${grounded.outcome} (score ${grounded.score})`);

const ungrounded = await tool.handler({ candidate: "The capital is probably Paris" });
console.log(`ungrounded answer -> ${ungrounded.outcome} (score ${ungrounded.score})`);

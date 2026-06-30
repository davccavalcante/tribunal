import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "tribunal/index": "src/tribunal/index.ts",
    "evaluators/index": "src/evaluators/index.ts",
    "judge/index": "src/judge/index.ts",
    "panel/index": "src/panel/index.ts",
    "rubric/index": "src/rubric/index.ts",
    "verdict/index": "src/verdict/index.ts",
    "synthesis/index": "src/synthesis/index.ts",
    "signing/index": "src/signing/index.ts",
    "audit/index": "src/audit/index.ts",
    "roles/index": "src/roles/index.ts",
    "adapter/index": "src/adapter/index.ts",
    "node/index": "src/node/index.ts",
    "edge/index": "src/edge/index.ts",
    "cli/index": "src/cli/index.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: false,
  splitting: false,
  treeshake: true,
  minify: false,
  platform: "neutral",
  target: "es2023",
  outExtension({ format }) {
    return { js: format === "cjs" ? ".cjs" : ".js" };
  },
});

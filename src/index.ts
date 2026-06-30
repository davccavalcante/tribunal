/**
 * Tribunal: governed verification and synthesis for Massive Intelligence (IM) outputs. The root barrel exports
 * the full node-free surface, configurable Thinker / Worker / Verifier roles, deterministic evaluators, a
 * model-as-judge, mixture-of-agents panels, governed verdicts and synthesis, Ed25519 signing, and a
 * tamper-evident SHA-256 audit chain. The core is verification logic over an injectable JudgeClient, so it is
 * provider-agnostic and runs anywhere Web Crypto is available.
 */

export * from "./adapter/index";
export * from "./audit/index";
export * from "./canonical";
export * from "./errors";
export * from "./evaluators/index";
export * from "./judge/index";
export * from "./panel/index";
export * from "./roles/index";
export * from "./rubric/index";
export * from "./severity";
export * from "./signing/index";
export * from "./synthesis/index";
export * from "./tribunal/index";
export * from "./types";
export * from "./verdict/index";

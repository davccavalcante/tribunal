/**
 * The three configurable deliberation roles. Tribunal makes them explicit and inspectable, the opposite of a
 * black box that hides who reasoned, who produced, and who checked. The Worker produces a candidate, the
 * Thinker frames the acceptance criteria, and the Verifier checks the candidate against them. The role-prompt
 * scaffolds below are plain strings a caller can feed to a real model-as-judge; they introduce no dependency.
 */

import { invariant } from "../errors";
import type { Role } from "../types";

export const ROLES: readonly Role[] = ["thinker", "worker", "verifier"];

export interface RoleDefinition {
  readonly role: Role;
  readonly purpose: string;
  readonly systemScaffold: string;
}

export const ROLE_DEFINITIONS: Readonly<Record<Role, RoleDefinition>> = {
  thinker: {
    role: "thinker",
    purpose: "Reason about the task and frame the acceptance criteria a good answer must satisfy.",
    systemScaffold:
      "You are the Thinker. Decompose the task and state the explicit, checkable criteria a correct answer must meet. Do not solve the task; define what 'passed' means.",
  },
  worker: {
    role: "worker",
    purpose: "Execute the task and produce a candidate answer to be judged.",
    systemScaffold:
      "You are the Worker. Produce the best answer to the task. Be concrete and complete; your output will be verified against explicit criteria.",
  },
  verifier: {
    role: "verifier",
    purpose: "Check a candidate against the criteria and report findings with calibrated severity.",
    systemScaffold:
      "You are the Verifier. Judge the candidate strictly against each criterion. Report a per-criterion score in [0, 1], whether it passed, and a short reason. Do not rewrite the answer; assess it.",
  },
};

/** Type guard for a valid role. */
export function isRole(value: unknown): value is Role {
  return value === "thinker" || value === "worker" || value === "verifier";
}

/** Look up the definition of a role. */
export function describeRole(role: Role): RoleDefinition {
  const definition = ROLE_DEFINITIONS[role];
  invariant(definition !== undefined, "INVALID_ROLE", `Unknown role: ${String(role)}`);
  return definition;
}

/**
 * Compose a Verifier system prompt that embeds a rubric summary. Returned as a plain string so any provider can
 * use it; Tribunal never calls a model itself.
 */
export function composeVerifierSystem(rubricSummary?: string): string {
  const base = ROLE_DEFINITIONS.verifier.systemScaffold;
  if (rubricSummary === undefined || rubricSummary.length === 0) {
    return base;
  }
  return `${base}\n\nCriteria:\n${rubricSummary}`;
}

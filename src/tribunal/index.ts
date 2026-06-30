/**
 * The Tribunal facade. Configure it with evaluators, an optional cross-verification panel, and a policy that
 * defines what "passed" means, then deliberate over candidates. `tryCandidate` returns a governed verdict;
 * `tryCase` judges several candidates and synthesizes a final answer with provenance; `sealedVerdict` signs the
 * verdict with Ed25519 and seals it into a tamper-evident audit chain. A clock is injectable so verdicts are
 * fully deterministic in tests.
 */

import { AuditChain, sealVerdict } from "../audit/index";
import { invariant } from "../errors";
import { runEvaluators } from "../evaluators/index";
import { deliberatePanel } from "../panel/index";
import { signVerdict } from "../signing/index";
import { governedSynthesis } from "../synthesis/index";
import type {
  AuditEntry,
  Candidate,
  CaseId,
  Clock,
  EvaluationContext,
  Evaluator,
  PanelConfig,
  PanelResult,
  SignedVerdict,
  SigningKeyPairJwk,
  SynthesisResult,
  SynthesisStrategy,
  TribunalConfig,
  TribunalSnapshot,
  Verdict,
  VerdictPolicy,
  VerificationCase,
} from "../types";
import { asCaseId } from "../types";
import { buildVerdict, DEFAULT_POLICY } from "../verdict/index";

export interface TryOptions {
  readonly caseId?: CaseId;
  readonly policy?: VerdictPolicy;
  readonly panel?: PanelConfig;
}

export interface TryCaseOptions {
  readonly policy?: VerdictPolicy;
  readonly panel?: PanelConfig;
  readonly strategy?: SynthesisStrategy;
}

export interface SealOptions extends TryOptions {
  readonly chain?: AuditChain;
}

export interface CaseResult {
  readonly verdicts: readonly Verdict[];
  readonly synthesis: SynthesisResult;
}

export interface SealedResult {
  readonly verdict: Verdict;
  readonly signed: SignedVerdict;
  readonly entry: AuditEntry;
  readonly chain: AuditChain;
}

export class Tribunal {
  private readonly evaluators: Evaluator[];
  private readonly panelConfig: PanelConfig | undefined;
  private readonly policy: VerdictPolicy;
  private readonly now: Clock;

  constructor(config: TribunalConfig = {}) {
    this.evaluators = [];
    for (const evaluator of config.evaluators ?? []) {
      this.addEvaluator(evaluator);
    }
    this.panelConfig = config.panel;
    this.policy = config.policy ?? DEFAULT_POLICY;
    this.now = config.now ?? (() => Date.now());
  }

  /** Register an evaluator, rejecting duplicate ids. */
  addEvaluator(evaluator: Evaluator): this {
    invariant(
      !this.evaluators.some((existing) => existing.id === evaluator.id),
      "INVALID_EVALUATOR",
      `duplicate evaluator id: ${evaluator.id}`,
    );
    this.evaluators.push(evaluator);
    return this;
  }

  get evaluatorCount(): number {
    return this.evaluators.length;
  }

  get hasPanel(): boolean {
    return this.panelConfig !== undefined;
  }

  listEvaluators(): readonly Evaluator[] {
    return [...this.evaluators];
  }

  private resolvePanel(override?: PanelConfig, policy?: VerdictPolicy): PanelConfig | undefined {
    const base = override ?? this.panelConfig;
    if (base === undefined) {
      return undefined;
    }
    const quorum = policy?.quorum;
    if (quorum !== undefined && base.quorum === undefined) {
      return { ...base, quorum };
    }
    return base;
  }

  /** Deliberate over a single candidate and return a governed verdict. */
  async tryCandidate(
    candidate: Candidate,
    context: EvaluationContext = {},
    options: TryOptions = {},
  ): Promise<Verdict> {
    const policy = options.policy ?? this.policy;
    const panelConfig = this.resolvePanel(options.panel, policy);

    const evaluations = await runEvaluators(this.evaluators, candidate, context);
    let panel: PanelResult | undefined;
    if (panelConfig !== undefined) {
      panel = await deliberatePanel(candidate, panelConfig, context);
    }

    invariant(
      evaluations.length > 0 || panel !== undefined,
      "INVALID_CONFIG",
      "a Tribunal needs at least one evaluator or a configured panel",
    );

    return buildVerdict({
      caseId: options.caseId ?? asCaseId(`case:${candidate.id}`),
      candidate,
      evaluations,
      policy,
      issuedAt: this.now(),
      ...(panel !== undefined ? { panel } : {}),
    });
  }

  /** Judge every candidate in a case and synthesize a final answer with provenance. */
  async tryCase(verificationCase: VerificationCase, options: TryCaseOptions = {}): Promise<CaseResult> {
    invariant(verificationCase.candidates.length > 0, "INVALID_CASE", "a case needs at least one candidate");
    const context: EvaluationContext = {
      ...(verificationCase.prompt !== undefined ? { prompt: verificationCase.prompt } : {}),
      ...(verificationCase.expected !== undefined ? { expected: verificationCase.expected } : {}),
    };
    const tryOptions: TryOptions = {
      caseId: verificationCase.id,
      ...(options.policy !== undefined ? { policy: options.policy } : {}),
      ...(options.panel !== undefined ? { panel: options.panel } : {}),
    };
    const verdicts: Verdict[] = [];
    for (const candidate of verificationCase.candidates) {
      verdicts.push(await this.tryCandidate(candidate, context, tryOptions));
    }
    const synthesis = governedSynthesis(verificationCase.candidates, verdicts, {
      ...(options.strategy !== undefined ? { strategy: options.strategy } : {}),
    });
    return { verdicts, synthesis };
  }

  /** Deliberate, sign the verdict with Ed25519, and seal it into a tamper-evident audit chain. */
  async sealedVerdict(
    candidate: Candidate,
    keyPair: SigningKeyPairJwk,
    context: EvaluationContext = {},
    options: SealOptions = {},
  ): Promise<SealedResult> {
    const verdict = await this.tryCandidate(candidate, context, options);
    const signed = await signVerdict(verdict, keyPair, { signedAt: this.now() });
    const chain = options.chain ?? new AuditChain();
    const entry = await sealVerdict(chain, signed, this.now());
    return { verdict, signed, entry, chain };
  }

  /** A descriptive snapshot of the configured evaluators, judges, and policy for inspection and audit. */
  snapshot(): TribunalSnapshot {
    return {
      version: 1,
      evaluators: this.evaluators.map((evaluator) => ({ id: evaluator.id, kind: evaluator.kind })),
      judges: this.panelConfig?.judges.map((judge) => judge.id) ?? [],
      policy: this.policy,
    };
  }
}

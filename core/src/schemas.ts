/**
 * Artifact schemas. Source of truth for specs/001-nutshell/data-model.md;
 * `bun run contracts` writes them to specs/001-nutshell/contracts/*.json.
 */
import { z } from "zod";

const sha = z
  .string()
  .regex(/^[0-9a-f]{40}$/)
  .describe("git commit SHA");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const repo = z
  .string()
  .regex(/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/)
  .describe("owner/name");

export const TerminalState = z.enum([
  "DETERMINISTIC_PROVEN",
  "FLAKY_BOUNDED",
  "CANNOT_REPRODUCE",
  "STALE_APPROVAL_REJECTED",
  "ENV_SETUP_BLOCKED",
]);

/** FR-01 */
export const Intake = z.object({
  repo,
  issue_number: z.int().positive(),
  head_sha: sha,
  payload_path: z.string(),
  payload_bytes: z.int().nonnegative(),
  payload_lines: z.int().nonnegative(),
  payload_sha256: sha256,
});

/** FR-02, FR-03 */
export const FailureSignature = z.object({
  kind: z.enum(["exception", "timeout", "signal", "exit_code", "none"]),
  exception_type: z.string().nullable(),
  normalized_message: z.string(),
  top_frames: z.array(z.string()).max(3),
  exit_code: z.int().nullable(),
  signature_sha256: sha256,
  normalizer_version: z.string(),
});

/** FR-04 */
export const Reduction = z.object({
  input_lines_before: z.int().nonnegative(),
  input_lines_after: z.int().nonnegative(),
  llm_candidates_tested: z.int().min(0).max(8),
  candidates_tested: z.int().nonnegative(),
  rejected_for_slippage: z.int().nonnegative(),
  minimality: z.enum(["locally-1-minimal", "budget-exhausted"]),
  baseline_signature_sha256: sha256,
  reproducer_path: z.string(),
  reproducer_sha256: sha256,
});

/** FR-05 */
export const Bisect = z.object({
  repo,
  good_sha: sha,
  bad_sha: sha,
  culprit_sha: sha.nullable(),
  status: z.enum(["FOUND", "INCONCLUSIVE_SKIPPED", "NOT_BISECTED"]),
  candidate_shas: z
    .array(sha)
    .describe("commits git could not tell apart; empty unless status is INCONCLUSIVE_SKIPPED"),
  steps: z.array(
    z.object({
      sha,
      outcome: z.enum(["good", "bad", "skip"]),
      reason: z.string(),
      signature_sha256: sha256.nullable(),
    }),
  ),
  counts: z.object({
    good: z.int().nonnegative(),
    bad: z.int().nonnegative(),
    skip: z.int().nonnegative(),
  }),
});

const Trials = z.object({ runs: z.int().nonnegative(), exact_failures: z.int().nonnegative() });

/** FR-06 */
export const Verdict = z.object({
  status: TerminalState,
  culprit_trials: Trials.nullable(),
  parent_trials: Trials.nullable(),
  interval: z
    .object({
      method: z.enum(["wilson", "rule-of-three", "exact-one-sided"]),
      level: z.literal(0.95),
      lower: z.number().min(0).max(1),
      upper: z.number().min(0).max(1),
    })
    .nullable(),
  fisher_p: z.object({ value: z.number().min(0).max(1), sided: z.enum(["one", "two"]) }).nullable(),
  notes: z.string(),
});

/** FR-08, FR-09, FR-10 */
export const GuardPostInput = z.object({
  repo,
  issue_number: z.int().positive(),
  bound_head_sha: sha,
  reproducer_sha256: sha256,
  body_markdown: z.string().min(1).max(65000),
  labels: z.array(z.string()).max(10),
});

export const GuardError = z.enum([
  "REPO_NOT_ALLOWED",
  "ISSUE_CLOSED",
  "STALE_APPROVAL_REJECTED",
  "HASH_MISMATCH",
  "GITHUB_ERROR",
]);

export const GuardPostOutput = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    comment_url: z.url(),
    labels_applied: z.array(z.string()),
    head_sha: sha,
  }),
  z.object({
    ok: z.literal(false),
    error: GuardError,
    detail: z.string(),
    live_head_sha: sha.optional(),
    fallback_path: z.string().optional(),
  }),
]);

/** Contract file name → schema. */
export const contracts = {
  intake: Intake,
  "failure-signature": FailureSignature,
  reduction: Reduction,
  bisect: Bisect,
  verdict: Verdict,
  "guard-post-input": GuardPostInput,
  "guard-post-output": GuardPostOutput,
} as const;

export type Intake = z.infer<typeof Intake>;
export type FailureSignature = z.infer<typeof FailureSignature>;
export type Reduction = z.infer<typeof Reduction>;
export type Bisect = z.infer<typeof Bisect>;
export type Verdict = z.infer<typeof Verdict>;
export type TerminalState = z.infer<typeof TerminalState>;
export type GuardPostInput = z.infer<typeof GuardPostInput>;
export type GuardPostOutput = z.infer<typeof GuardPostOutput>;

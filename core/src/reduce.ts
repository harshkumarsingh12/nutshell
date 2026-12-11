import type { FailureSignature, Reduction } from "./schemas.ts";

/** FR-04: hard cap on LLM semantic candidates; also stop after this many consecutive misses. */
export const MAX_LLM_CANDIDATES = 8;
export const MAX_CONSECUTIVE_MISSES = 2;

export type CandidateOutcome = "keeps-signature" | "slippage" | "passes";

/** Runs a candidate input and classifies it against the baseline (FR-03). */
export type CandidateCheck = (lines: string[]) => Promise<CandidateOutcome>;

/** FR-03: verify one candidate (an LLM proposal or a ddmin step) against the baseline signature. */
export async function verifyCandidate(
  _lines: string[],
  _baseline: FailureSignature,
  _check: CandidateCheck,
): Promise<CandidateOutcome> {
  throw new Error("not implemented: FR-03");
}

/**
 * FR-04: deterministic ddmin (Zeller & Hildebrandt) over lines, accepting a subset only when `check`
 * returns "keeps-signature". The result is locally 1-minimal unless the budget runs out.
 */
export async function ddmin(
  _lines: string[],
  _check: CandidateCheck,
  _budget: { maxRuns: number },
): Promise<{ lines: string[]; stats: Pick<Reduction, "candidates_tested" | "rejected_for_slippage" | "minimality"> }> {
  throw new Error("not implemented: FR-04");
}

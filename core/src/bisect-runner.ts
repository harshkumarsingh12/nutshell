import type { RunResult } from "./runner.ts";
import type { Bisect, FailureSignature } from "./schemas.ts";

/** Exit codes `git bisect run` understands. */
export const BISECT_EXIT = { good: 0, bad: 1, skip: 125 } as const;

export type BisectOutcome = keyof typeof BISECT_EXIT;

/**
 * FR-05: tri-state predicate (ADR 0002). bad iff the exact baseline signature; good iff exit 0;
 * anything else (ImportError, setup failure, other crash, timeout) is skip.
 */
export function classifyCommit(_run: RunResult, _baseline: FailureSignature): BisectOutcome {
  throw new Error("not implemented: FR-05");
}

/** FR-05: drive `git bisect` between good and bad, recording every step and the skip count. */
export async function runBisect(_opts: {
  repoDir: string;
  repo: string;
  goodSha: string;
  badSha: string;
  baseline: FailureSignature;
  reproCmd: string[];
}): Promise<Bisect> {
  throw new Error("not implemented: FR-05");
}

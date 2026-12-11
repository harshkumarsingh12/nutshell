import type { Verdict } from "./schemas.ts";

export interface Interval {
  lower: number;
  upper: number;
}

/** FR-06: Wilson score interval at 95%. 6/40 → [0.0706, 0.2907]. */
export function wilson95(_k: number, _n: number): Interval {
  throw new Error("not implemented: FR-06");
}

/** FR-06: Rule of Three, conservative 95% upper bound for k = 0: 3/n. */
export function ruleOfThree(_n: number): number {
  throw new Error("not implemented: FR-06");
}

/** FR-06: exact one-sided 95% upper bound for k = 0: 1 − 0.05^(1/n). n = 30 → 0.0950. */
export function exactOneSidedUpper(_n: number): number {
  throw new Error("not implemented: FR-06");
}

/** FR-06: Fisher exact test for culprit failures vs parent failures. 10/10 vs 0/10 → two-sided 1.083e-5. */
export function fisherExact(
  _culpritFail: number,
  _culpritRuns: number,
  _parentFail: number,
  _parentRuns: number,
  _sided: "one" | "two",
): number {
  throw new Error("not implemented: FR-06");
}

/** FR-06: map trial counts to a terminal state with its bound. Never returns anything meaning "fixed". */
export function decideVerdict(_trials: {
  culprit: { runs: number; exact_failures: number };
  parent: { runs: number; exact_failures: number };
}): Verdict {
  throw new Error("not implemented: FR-06");
}

import type { Verdict } from "./schemas.ts";

export interface Interval {
  lower: number;
  upper: number;
}

export interface Trials {
  runs: number;
  exact_failures: number;
}

/** Trials needed on each side before a deterministic claim (spec terminal states). */
export const DETERMINISTIC_RUNS = 10;

const Z95 = 1.959963984540054;

/** FR-06: Wilson score interval at 95%. 6/40 → [0.0706, 0.2907]. */
export function wilson95(k: number, n: number): Interval {
  if (n <= 0) throw new Error("wilson95: n must be > 0");
  const p = k / n;
  const z2 = Z95 * Z95;
  const d = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / d;
  const half = (Z95 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / d;
  return { lower: Math.max(0, center - half), upper: Math.min(1, center + half) };
}

/** FR-06: Rule of Three, conservative 95% upper bound for k = 0: 3/n. */
export function ruleOfThree(n: number): number {
  return Math.min(1, 3 / n);
}

/** FR-06: exact one-sided 95% upper bound for k = 0: 1 − 0.05^(1/n). n = 30 → 0.0950. */
export function exactOneSidedUpper(n: number): number {
  return 1 - 0.05 ** (1 / n);
}

function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/**
 * FR-06: Fisher exact test on the 2x2 table (culprit failures vs parent failures).
 * "one" = culprit fails more often than parent; "two" = sum of tables no more likely than the observed one.
 * 10/10 vs 0/10 → two-sided 1.083e-5, one-sided 5.413e-6.
 */
export function fisherExact(
  culpritFail: number,
  culpritRuns: number,
  parentFail: number,
  parentRuns: number,
  sided: "one" | "two",
): number {
  const total = culpritRuns + parentRuns;
  const fails = culpritFail + parentFail;
  const p = (x: number) =>
    Math.exp(logChoose(fails, x) + logChoose(total - fails, culpritRuns - x) - logChoose(total, culpritRuns));
  const lo = Math.max(0, culpritRuns - (total - fails));
  const hi = Math.min(fails, culpritRuns);
  const observed = p(culpritFail);
  let sum = 0;
  for (let x = lo; x <= hi; x++) {
    if (sided === "one" ? x >= culpritFail : p(x) <= observed * (1 + 1e-7)) sum += p(x);
  }
  return Math.min(1, sum);
}

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

/**
 * FR-06: map trial counts to a terminal state with its bound. Missing evidence lowers authority (I2):
 * without clean parent trials nothing is called deterministic, and zero failures is an upper bound, never a fix.
 */
export function decideVerdict(trials: { culprit: Trials; parent: Trials | null }): Verdict {
  const { culprit, parent } = trials;
  const k = culprit.exact_failures;
  const n = culprit.runs;
  if (n <= 0) throw new Error("decideVerdict: no culprit runs");

  const parentClean = parent !== null && parent.runs >= DETERMINISTIC_RUNS && parent.exact_failures === 0;
  if (k === n && n >= DETERMINISTIC_RUNS && parentClean && parent) {
    const p = fisherExact(k, n, 0, parent.runs, "two");
    return {
      status: "DETERMINISTIC_PROVEN",
      culprit_trials: culprit,
      parent_trials: parent,
      interval: null,
      fisher_p: { value: p, sided: "two" },
      notes: `Fails ${k}/${n} at the culprit with the exact signature and passes ${parent.runs}/${parent.runs} at its parent. Fisher exact p = ${p.toExponential(3)} (two-sided).`,
    };
  }

  if (k === 0) {
    const upper = exactOneSidedUpper(n);
    return {
      status: "FLAKY_BOUNDED",
      culprit_trials: culprit,
      parent_trials: parent,
      interval: { method: "exact-one-sided", level: 0.95, lower: 0, upper },
      fisher_p: null,
      notes: `No exact-signature failures in ${n} runs. The failure rate is at most ${pct(upper)} (exact one-sided 95% bound; the Rule of Three gives ${pct(ruleOfThree(n))}). This is an upper bound, not evidence that the bug is gone.`,
    };
  }

  if (parent && parent.exact_failures > 0) {
    const { lower, upper } = wilson95(parent.exact_failures, parent.runs);
    return {
      status: "FLAKY_BOUNDED",
      culprit_trials: culprit,
      parent_trials: parent,
      interval: { method: "wilson", level: 0.95, lower, upper },
      fisher_p: { value: fisherExact(k, n, parent.exact_failures, parent.runs, "one"), sided: "one" },
      notes: `The parent also fails ${parent.exact_failures}/${parent.runs} with the exact signature (95% Wilson interval ${pct(lower)} to ${pct(upper)}), so the culprit attribution is uncertain.`,
    };
  }

  const { lower, upper } = wilson95(k, n);
  const why =
    k === n ? " No clean parent trials, so a deterministic failure is not claimed." : " The failure is intermittent.";
  return {
    status: "FLAKY_BOUNDED",
    culprit_trials: culprit,
    parent_trials: parent,
    interval: { method: "wilson", level: 0.95, lower, upper },
    fisher_p: parent ? { value: fisherExact(k, n, 0, parent.runs, "one"), sided: "one" } : null,
    notes: `Fails ${k}/${n} with the exact signature; 95% Wilson interval ${pct(lower)} to ${pct(upper)}.${why}`,
  };
}

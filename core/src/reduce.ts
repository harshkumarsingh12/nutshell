import { join } from "node:path";
import { parseCommand, runCandidate } from "./runner.ts";
import type { FailureSignature, Reduction } from "./schemas.ts";
import { computeSignature, sameFailure } from "./signature.ts";

/** FR-04: hard cap on LLM semantic candidates; also stop after this many consecutive misses. */
export const MAX_LLM_CANDIDATES = 8;
export const MAX_CONSECUTIVE_MISSES = 2;

/** keeps-signature = same failure as the baseline; slippage = fails differently (FR-03); passes = exit 0. */
export type CandidateOutcome = "keeps-signature" | "slippage" | "passes";

/** Runs a candidate input and classifies it against the baseline signature (FR-03). */
export type CandidateCheck = (lines: string[]) => Promise<CandidateOutcome>;

export interface DdminResult {
  lines: string[];
  stats: Pick<Reduction, "candidates_tested" | "rejected_for_slippage" | "minimality">;
}

function split<T>(items: T[], n: number): T[][] {
  const out: T[][] = [];
  const size = items.length / n;
  for (let i = 0; i < n; i++) out.push(items.slice(Math.round(i * size), Math.round((i + 1) * size)));
  return out.filter((c) => c.length > 0);
}

/**
 * FR-04: deterministic ddmin (Zeller & Hildebrandt 2002) over lines. A subset is accepted only when `check` says it
 * keeps the baseline signature, so slippage can never be "reduced into". Identical candidates are tested once.
 * The result is locally 1-minimal (removing any single remaining line loses the signature) unless the budget runs out.
 */
export async function ddmin(input: string[], check: CandidateCheck, budget: { maxRuns: number }): Promise<DdminResult> {
  const cache = new Map<string, CandidateOutcome>();
  let tested = 0;
  let slipped = 0;
  const test = async (lines: string[]): Promise<CandidateOutcome | "budget"> => {
    const key = lines.join("\n");
    const hit = cache.get(key);
    if (hit) return hit;
    if (tested >= budget.maxRuns) return "budget";
    tested++;
    const outcome = await check(lines);
    if (outcome === "slippage") slipped++;
    cache.set(key, outcome);
    return outcome;
  };

  const first = await test(input);
  if (first !== "keeps-signature")
    throw new Error(`ddmin: the starting input does not reproduce the baseline (${first})`);

  let current = input;
  let n = 2;
  let exhausted = false;
  outer: while (current.length >= 2) {
    const chunks = split(current, n);
    // Try each chunk alone, then each complement (the classic two passes).
    for (const [mode, candidates] of [
      ["subset", chunks],
      ["complement", chunks.map((_, i) => chunks.filter((__, j) => j !== i).flat())],
    ] as const) {
      for (const candidate of candidates) {
        if (candidate.length === 0 || candidate.length === current.length) continue;
        const outcome = await test(candidate);
        if (outcome === "budget") {
          exhausted = true;
          break outer;
        }
        if (outcome === "keeps-signature") {
          current = candidate;
          n = mode === "subset" ? 2 : Math.max(n - 1, 2);
          continue outer;
        }
      }
    }
    if (n >= current.length) break;
    n = Math.min(n * 2, current.length);
  }

  return {
    lines: current,
    stats: {
      candidates_tested: tested,
      rejected_for_slippage: slipped,
      minimality: exhausted ? "budget-exhausted" : "locally-1-minimal",
    },
  };
}

export interface LedgerEntry {
  file: string;
  outcome: CandidateOutcome;
  lines: number;
}

/**
 * FR-04: code enforces the LLM budget (I1). Returns why another semantic candidate is not allowed, or null.
 * The ledger is the record of every `reduce --verify` call in this working directory.
 */
export function llmBudgetExceeded(ledger: LedgerEntry[]): string | null {
  if (ledger.length >= MAX_LLM_CANDIDATES) return `the LLM candidate budget (${MAX_LLM_CANDIDATES}) is used up`;
  const tail = ledger.slice(-MAX_CONSECUTIVE_MISSES);
  if (tail.length === MAX_CONSECUTIVE_MISSES && tail.every((e) => e.outcome !== "keeps-signature")) {
    return `${MAX_CONSECUTIVE_MISSES} consecutive candidates missed`;
  }
  return null;
}

/** FR-03: classify a candidate's signature against the baseline. */
export function classify(sig: FailureSignature, baseline: FailureSignature): CandidateOutcome {
  if (sameFailure(sig, baseline)) return "keeps-signature";
  return sig.kind === "none" ? "passes" : "slippage";
}

export interface CheckerOptions {
  /** Command line with `{input}`, e.g. `python repro.py {input}` (no shell, see parseCommand). */
  cmd: string;
  cwd: string;
  baseline: FailureSignature;
  libraryRoots: string[];
  /** Where candidate files are written; must be outside the target repo. */
  workDir: string;
  /** Candidate file extension, kept from the payload so parsers that sniff it behave the same. */
  ext: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

/** A CandidateCheck that writes the lines to a file, runs the repro command and compares signatures. */
export function makeChecker(opts: CheckerOptions): CandidateCheck {
  const file = join(opts.workDir, `candidate${opts.ext}`);
  return async (lines) => {
    await Bun.write(file, lines.length ? `${lines.join("\n")}\n` : "");
    const run = await runCandidate(parseCommand(opts.cmd, { input: file }), {
      cwd: opts.cwd,
      env: opts.env,
      timeoutMs: opts.timeoutMs,
    });
    return classify(computeSignature(run, opts.libraryRoots), opts.baseline);
  };
}

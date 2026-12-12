#!/usr/bin/env bun
/**
 * FR-12 baseline (issue #23): the honest "plain script" comparison. Exit-code-only ddmin and `git bisect`
 * on "exit != 0". No FailureSignature, no slippage check, no skip, no flake bounds.
 *
 *   bun benchmark/plain-ddmin-bisect.ts [--bug <id>] [--all] [--corpus <path>] [--repos-dir <dir>] [--max-runs <n>]
 */
import { existsSync, mkdirSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { git } from "../core/src/bisect-runner.ts";
import { parseCommand, type RunResult, runCandidate } from "../core/src/runner.ts";
import { computeSignature, sameFailure } from "../core/src/signature.ts";
import type { CorpusBug } from "./run-benchmark.ts";

/** Default reduction run budget, aligned with benchmark/run-benchmark.ts (500 [DESIGN]). */
export const DEFAULT_MAX_RUNS = 500;

/** Exit-code-only predicate: true means the candidate failed (exit != 0 or timed out); false means exit 0. */
export type ExitCodeCheck = (lines: string[]) => Promise<boolean>;

export interface PlainDdminResult {
  lines: string[];
  executions: number;
  minimality: "locally-1-minimal" | "budget-exhausted";
}

export interface PlainBisectStep {
  sha: string;
  outcome: "good" | "bad";
}

export interface PlainBisectResult {
  status: "FOUND" | "NOT_BISECTED";
  culprit_sha: string | null;
  steps: PlainBisectStep[];
}

export interface BaselineResult {
  bug_id: string;
  tool: "baseline";
  /** Post-hoc evaluation only (never used by the baseline): null when nothing was reduced. */
  signature_integrity: boolean | null;
  executions: number;
  final_lines: number;
  verdict: "FOUND" | "NOT_BISECTED" | "CANNOT_REPRODUCE";
  synthetic: boolean;
  culprit_sha: string | null;
  reproducer_path: string | null;
  minimality: "locally-1-minimal" | "budget-exhausted" | "not-reduced";
}

function split<T>(items: T[], n: number): T[][] {
  const out: T[][] = [];
  const size = items.length / n;
  for (let i = 0; i < n; i++) out.push(items.slice(Math.round(i * size), Math.round((i + 1) * size)));
  return out.filter((c) => c.length > 0);
}

/** True iff the process exited non-zero, was killed by a signal, or timed out. */
export function isNonZeroExit(run: RunResult): boolean {
  return run.timedOut || run.exitCode !== 0;
}

/** Resolve `python` to `python3` when only `python3` is on PATH (e.g. macOS/Linux). */
export function resolvePython(cmd: string[]): string[] {
  if (cmd[0] === "python" && !Bun.which("python") && Bun.which("python3")) {
    return ["python3", ...cmd.slice(1)];
  }
  return cmd;
}

/**
 * FR-12: exit-code-only ddmin (Zeller & Hildebrandt 2002) over lines.
 * Accepts ANY candidate where `check(lines)` returns true (non-zero exit), with no signature check and no slippage
 * rejection. Identical candidates are tested once.
 */
export async function plainDdmin(
  input: string[],
  check: ExitCodeCheck,
  budget: { maxRuns: number },
): Promise<PlainDdminResult> {
  const cache = new Map<string, boolean>();
  let tested = 0;
  const test = async (lines: string[]): Promise<boolean | "budget"> => {
    const key = lines.join("\n");
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    if (tested >= budget.maxRuns) return "budget";
    tested++;
    const failed = await check(lines);
    cache.set(key, failed);
    return failed;
  };

  const first = await test(input);
  if (first !== true) {
    throw new Error(`plainDdmin: the starting input did not fail (${first})`);
  }

  let current = input;
  let n = 2;
  let exhausted = false;
  outer: while (current.length >= 2) {
    const chunks = split(current, n);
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
        if (outcome) {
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
    executions: tested,
    minimality: exhausted ? "budget-exhausted" : "locally-1-minimal",
  };
}

export interface PlainBisectOptions {
  repoDir: string;
  goodSha: string;
  badSha: string;
  cmd: string;
  input: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

const FIRST_BAD = /^([0-9a-f]{40}) is the first '?bad'? commit/m;

function bisectStep(repoDir: string, ...args: string[]): { exitCode: number; out: string } {
  const r = Bun.spawnSync(["git", "-C", repoDir, "bisect", ...args]);
  return { exitCode: r.exitCode, out: `${r.stdout.toString()}${r.stderr.toString()}` };
}

/**
 * FR-12: exit-code-only git bisect between good and bad. Every commit is marked `good` (exit 0) or `bad` (exit != 0);
 * there is no signature comparison and no `skip` (125). Restores the repo's original HEAD in `finally`.
 */
export async function plainBisect(opts: PlainBisectOptions): Promise<PlainBisectResult> {
  const { repoDir } = opts;
  const goodSha = git(repoDir, "rev-parse", `${opts.goodSha}^{commit}`);
  const badSha = git(repoDir, "rev-parse", `${opts.badSha}^{commit}`);
  const branch = git(repoDir, "rev-parse", "--abbrev-ref", "HEAD");
  const original = branch === "HEAD" ? git(repoDir, "rev-parse", "HEAD") : branch;
  const steps: PlainBisectStep[] = [];

  const testHead = async (): Promise<"good" | "bad"> => {
    const sha = git(repoDir, "rev-parse", "HEAD");
    const run = await runCandidate(resolvePython(parseCommand(opts.cmd, { input: opts.input })), {
      cwd: repoDir,
      env: opts.env,
      timeoutMs: opts.timeoutMs,
    });
    const outcome = isNonZeroExit(run) ? "bad" : "good";
    steps.push({ sha, outcome });
    return outcome;
  };

  try {
    git(repoDir, "checkout", "-q", "--detach", badSha);
    const badOutcome = await testHead();
    git(repoDir, "checkout", "-q", "--detach", goodSha);
    const goodOutcome = await testHead();
    if (badOutcome !== "bad" || goodOutcome !== "good") {
      return { status: "NOT_BISECTED", culprit_sha: null, steps };
    }

    let step = bisectStep(repoDir, "start", badSha, goodSha);
    if (step.exitCode !== 0 && !FIRST_BAD.test(step.out)) {
      return { status: "NOT_BISECTED", culprit_sha: null, steps };
    }
    for (let guard = 0; guard < 1000; guard++) {
      const m = step.out.match(FIRST_BAD);
      if (m) return { status: "FOUND", culprit_sha: m[1] as string, steps };
      step = bisectStep(repoDir, await testHead());
    }
    throw new Error(`plainBisect did not terminate: ${step.out.trim()}`);
  } finally {
    Bun.spawnSync(["git", "-C", repoDir, "bisect", "reset", "--quiet"]);
    Bun.spawnSync(["git", "-C", repoDir, "checkout", "-q", original]);
  }
}

function ensureTargetRepo(bug: CorpusBug, reposDir: string): string {
  const dir = resolve(reposDir, bug.id);
  if (!existsSync(dir)) {
    mkdirSync(dirname(dir), { recursive: true });
    if (bug.synthetic) {
      mkdirSync(dir, { recursive: true });
    } else {
      const url = `https://github.com/${bug.fork_repo ?? bug.upstream_repo}.git`;
      const proc = Bun.spawnSync(["git", "clone", "--quiet", url, dir], { stderr: "pipe" });
      if (proc.exitCode !== 0) {
        throw new Error(`git clone failed for ${bug.id}: ${proc.stderr.toString()}`);
      }
    }
  }
  return dir;
}

/** Runs the exit-code-only baseline on a single corpus bug and returns a result consumable by run-benchmark.ts. */
export async function runBaselineBug(
  bug: CorpusBug,
  opts: { corpusDir: string; reposDir: string; workBaseDir?: string; maxRuns?: number },
): Promise<BaselineResult> {
  if (!bug.payload_path) {
    throw new Error(`bug ${bug.id} has no payload_path in the corpus`);
  }

  const workDir = resolve(opts.workBaseDir ?? ".nutshell/baseline-work", bug.id);
  mkdirSync(workDir, { recursive: true });
  const repoDir = ensureTargetRepo(bug, opts.reposDir);
  if (!bug.synthetic) git(repoDir, "checkout", "-q", "--detach", bug.bad_sha);

  const reproPath = resolve(repoDir, "repro.py");
  await Bun.write(reproPath, bug.repro_script);
  const payloadFile = resolve(opts.corpusDir, bug.payload_path);
  const payloadText = await Bun.file(payloadFile).text();
  const payloadLines = payloadText.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const ext = extname(payloadFile) || ".txt";

  const repoPosix = repoDir.replace(/\\/g, "/");
  const env = Object.fromEntries(Object.entries(bug.env).map(([k, v]) => [k, v.replace(/\{repo\}/g, repoPosix)]));
  const cmd = bug.repro_command.replace(/\{repo\}/g, repoPosix);
  const runOnce = (inputPath: string) =>
    runCandidate(resolvePython(parseCommand(cmd, { input: resolve(inputPath) })), {
      cwd: repoDir,
      env,
    });

  // Single initial run (no 3-run baseline stability check, no flake trials).
  const initialRun = await runOnce(payloadFile);
  if (!isNonZeroExit(initialRun)) {
    return {
      bug_id: bug.id,
      tool: "baseline",
      signature_integrity: null,
      executions: 1,
      final_lines: payloadLines.length,
      verdict: "CANNOT_REPRODUCE",
      synthetic: bug.synthetic,
      culprit_sha: null,
      reproducer_path: null,
      minimality: "not-reduced",
    };
  }

  // Record the exact RunResult for every accepted candidate so post-hoc signature_integrity needs no extra run.
  const initialKey = payloadLines.join("\n");
  const failingRuns = new Map<string, RunResult>([[initialKey, initialRun]]);
  const candidateFile = join(workDir, `candidate${ext}`);
  const check: ExitCodeCheck = async (lines) => {
    const key = lines.join("\n");
    if (key === initialKey) return true;
    await Bun.write(candidateFile, lines.length ? `${key}\n` : "");
    const res = await runOnce(candidateFile);
    if (isNonZeroExit(res)) {
      failingRuns.set(key, res);
      return true;
    }
    return false;
  };

  const reduced = await plainDdmin(payloadLines, check, { maxRuns: opts.maxRuns ?? DEFAULT_MAX_RUNS });
  const minPath = resolve(workDir, `minimal${ext}`);
  await Bun.write(minPath, `${reduced.lines.join("\n")}\n`);

  // Post-hoc benchmark metric only: compare the original crash's signature with the final reduced reproducer's.
  const initialSig = computeSignature(initialRun, [repoDir]);
  const finalRun = failingRuns.get(reduced.lines.join("\n")) ?? initialRun;
  const finalSig = computeSignature(finalRun, [repoDir]);
  const signatureIntegrity = sameFailure(finalSig, initialSig);

  let verdict: BaselineResult["verdict"] = "NOT_BISECTED";
  let culpritSha: string | null = null;
  if (!bug.synthetic) {
    const bisected = await plainBisect({
      repoDir,
      goodSha: bug.good_sha,
      badSha: bug.bad_sha,
      cmd,
      input: minPath,
      env,
    });
    verdict = bisected.status;
    culpritSha = bisected.culprit_sha;
  }

  return {
    bug_id: bug.id,
    tool: "baseline",
    signature_integrity: signatureIntegrity,
    executions: reduced.executions,
    final_lines: reduced.lines.length,
    verdict,
    synthetic: bug.synthetic,
    culprit_sha: culpritSha,
    reproducer_path: minPath,
    minimality: reduced.minimality,
  };
}

export async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      bug: { type: "string" },
      all: { type: "boolean", default: false },
      corpus: { type: "string", default: "benchmark/bug_corpus.json" },
      "repos-dir": { type: "string", default: ".nutshell/bench-repos" },
      "work-dir": { type: "string", default: ".nutshell/baseline-work" },
      "max-runs": { type: "string", default: String(DEFAULT_MAX_RUNS) },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });

  if (values.help) {
    console.log(
      "usage: bun benchmark/plain-ddmin-bisect.ts [--bug <id>] [--all] [--corpus <path>] [--repos-dir <dir>] [--max-runs <n>]",
    );
    return 0;
  }

  const maxRuns = Number(values["max-runs"]);
  if (!Number.isInteger(maxRuns) || maxRuns < 1) {
    console.error(`invalid --max-runs: ${values["max-runs"]}`);
    return 1;
  }

  const corpusPath = resolve(values.corpus);
  const corpus = (await Bun.file(corpusPath).json()) as { bugs: CorpusBug[] };
  const corpusDir = dirname(corpusPath);

  if (values.bug) {
    const bug = corpus.bugs.find((b) => b.id === values.bug);
    if (!bug) {
      console.error(`unknown bug id: ${values.bug}`);
      return 1;
    }
    const result = await runBaselineBug(bug, {
      corpusDir,
      reposDir: values["repos-dir"],
      workBaseDir: values["work-dir"],
      maxRuns,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  const selected = values.all
    ? corpus.bugs.filter((b) => b.payload_path !== null)
    : corpus.bugs.filter((b) => b.role === "primary");
  if (selected.length === 0) {
    console.error("no matching bugs in corpus");
    return 1;
  }

  const results: BaselineResult[] = [];
  for (const bug of selected) {
    results.push(
      await runBaselineBug(bug, {
        corpusDir,
        reposDir: values["repos-dir"],
        workBaseDir: values["work-dir"],
        maxRuns,
      }),
    );
  }
  console.log(JSON.stringify(results, null, 2));
  return 0;
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));

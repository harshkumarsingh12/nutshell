#!/usr/bin/env bun
/**
 * FR-12 runner (issue #24): runs Nutshell's core and the plain baseline on every corpus bug and appends one entry
 * per (bug, tool) to results_log.json: commit_sha, timestamp, bug_id, tool, signature_integrity, executions,
 * final_lines, verdict, synthetic. Ties and losses are recorded as-is.
 *
 *   bun benchmark/run-benchmark.ts [--tool nutshell|baseline|all] [--bug <id>] [--markdown]
 */
import { existsSync, mkdirSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { git, runBisect } from "../core/src/bisect-runner.ts";
import { DETERMINISTIC_RUNS, decideVerdict } from "../core/src/flake-stats.ts";
import { ddmin, makeChecker } from "../core/src/reduce.ts";
import { parseCommand, runCandidate } from "../core/src/runner.ts";
import type { FailureSignature } from "../core/src/schemas.ts";
import { computeSignature, sameFailure } from "../core/src/signature.ts";

export type ToolName = "nutshell" | "baseline";

export interface BenchmarkEntry {
  commit_sha: string;
  timestamp: string;
  bug_id: string;
  tool: ToolName;
  /** null when nothing was reduced (flaky or unreproducible input). */
  signature_integrity: boolean | null;
  executions: number;
  final_lines: number;
  verdict: string;
  synthetic: boolean;
}

export interface ResultsLog {
  status: string;
  $comment?: string;
  runs: BenchmarkEntry[];
}

export interface CorpusBug {
  id: string;
  role: "primary" | "reserve";
  case: "deterministic" | "slippage-trap" | "flaky";
  upstream_repo: string;
  fork_repo: string | null;
  payload_path: string | null;
  good_sha: string;
  bad_sha: string;
  repro_command: string;
  repro_script: string;
  env: Record<string, string>;
  expected_exception: string;
  synthetic: boolean;
}

const DEFAULT_COMMENT =
  "FR-12, NFR-04. Appended by benchmark/run-benchmark.ts only. Every number here is [MEASURED] with its commit SHA and timestamp.";

/** Reads results_log.json, appends new entries, and writes it back. */
export async function appendLogEntries(logPath: string, entries: BenchmarkEntry[]): Promise<ResultsLog> {
  let existing: ResultsLog = { status: "no measurements yet", $comment: DEFAULT_COMMENT, runs: [] };
  if (existsSync(logPath)) {
    existing = (await Bun.file(logPath).json()) as ResultsLog;
  }
  const runs = [...(existing.runs ?? []), ...entries];
  const updated: ResultsLog = {
    status: runs.length > 0 ? "measured" : existing.status,
    $comment: existing.$comment ?? DEFAULT_COMMENT,
    runs,
  };
  mkdirSync(dirname(resolve(logPath)), { recursive: true });
  await Bun.write(logPath, `${JSON.stringify(updated, null, 2)}\n`);
  return updated;
}

export interface ToolSummary {
  count: number;
  integrityPass: number;
  meanExecutions: number;
  meanFinalLines: number;
  flakyBoundedCount: number;
  flakyTotalCount: number;
}

function summarizeTool(runs: BenchmarkEntry[], tool: ToolName): ToolSummary {
  const rows = runs.filter((r) => r.tool === tool);
  if (rows.length === 0) {
    return {
      count: 0,
      integrityPass: 0,
      meanExecutions: 0,
      meanFinalLines: 0,
      flakyBoundedCount: 0,
      flakyTotalCount: 0,
    };
  }
  // Reduction metrics only cover runs that reduced something.
  const reduced = rows.filter((r) => r.signature_integrity !== null);
  const mean = (f: (r: BenchmarkEntry) => number) =>
    reduced.length ? reduced.reduce((s, r) => s + f(r), 0) / reduced.length : 0;
  const integrityPass = reduced.filter((r) => r.signature_integrity).length;
  const meanExecutions = mean((r) => r.executions);
  const meanFinalLines = mean((r) => r.final_lines);
  const flakyRows = rows.filter((r) => r.verdict === "FLAKY_BOUNDED" || r.bug_id === "bug-3");
  const flakyBoundedCount = flakyRows.filter((r) => r.verdict === "FLAKY_BOUNDED").length;
  return {
    count: reduced.length,
    integrityPass,
    meanExecutions,
    meanFinalLines,
    flakyBoundedCount,
    flakyTotalCount: flakyRows.length,
  };
}

export function compareMetric(nutshellVal: number, baselineVal: number, higherIsBetter: boolean): string {
  if (Math.abs(nutshellVal - baselineVal) < 1e-9) return "tie";
  const nutshellWins = higherIsBetter ? nutshellVal > baselineVal : nutshellVal < baselineVal;
  return nutshellWins ? "nutshell" : "baseline";
}

/** Formats the README comparison table with [MEASURED] labels, reporting ties and losses openly. */
export function formatMarkdownTable(runs: BenchmarkEntry[]): string {
  if (runs.length === 0) {
    return [
      "| Metric | Nutshell | Plain ddmin + bisect baseline | Winner |",
      "|---|---|---|---|",
      "| Signature integrity of the final repro | no measurements yet | no measurements yet | - |",
    ].join("\n");
  }
  const n = summarizeTool(runs, "nutshell");
  const b = summarizeTool(runs, "baseline");
  const fmtRate = (s: ToolSummary) =>
    s.count
      ? `${s.integrityPass}/${s.count} (${Math.round((s.integrityPass / s.count) * 100)}%) \`[MEASURED]\``
      : "n/a";
  const fmtNum = (s: ToolSummary, val: number) => (s.count ? `${val.toFixed(1)} \`[MEASURED]\`` : "n/a");
  const both = n.count > 0 && b.count > 0;
  const syntheticNote = runs.some((r) => r.synthetic)
    ? "\n\n_Includes `SYNTHETIC` flaky fixture entries marked `synthetic: true` in `benchmark/results_log.json`._"
    : "";

  return (
    [
      "| Metric | Nutshell | Plain ddmin + bisect baseline | Winner |",
      "|---|---|---|---|",
      `| Signature integrity of the final repro | ${fmtRate(n)} | ${fmtRate(b)} | ${both ? compareMetric(n.integrityPass / n.count, b.integrityPass / b.count, true) : "-"} |`,
      `| Candidate executions to minimal repro (mean) | ${fmtNum(n, n.meanExecutions)} | ${fmtNum(b, b.meanExecutions)} | ${both ? compareMetric(n.meanExecutions, b.meanExecutions, false) : "-"} |`,
      `| Final reproducer lines (mean) | ${fmtNum(n, n.meanFinalLines)} | ${fmtNum(b, b.meanFinalLines)} | ${both ? compareMetric(n.meanFinalLines, b.meanFinalLines, false) : "-"} |`,
      `| Flake verdict honesty (\`FLAKY_BOUNDED\`) | ${n.flakyTotalCount ? `${n.flakyBoundedCount}/${n.flakyTotalCount} \`[MEASURED]\`` : "n/a"} | ${b.flakyTotalCount ? `${b.flakyBoundedCount}/${b.flakyTotalCount} \`[MEASURED]\`` : "0 (no flake bound)"} | ${both ? compareMetric(n.flakyBoundedCount, b.flakyBoundedCount, true) : "-"} |`,
    ].join("\n") + syntheticNote
  );
}

function repoCommitSha(): string {
  try {
    return git(process.cwd(), "rev-parse", "--short=12", "HEAD");
  } catch {
    return "unknown";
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

/** Runs @nutshell/core on a single corpus bug and returns its BenchmarkEntry. */
export async function runNutshellOnBug(
  bug: CorpusBug,
  opts: { reposDir: string; commitSha: string },
): Promise<BenchmarkEntry> {
  const workDir = resolve(".nutshell/bench-work", bug.id);
  mkdirSync(workDir, { recursive: true });
  const repoDir = ensureTargetRepo(bug, opts.reposDir);
  if (!bug.synthetic) git(repoDir, "checkout", "-q", "--detach", bug.bad_sha);

  const reproPath = resolve(repoDir, "repro.py");
  await Bun.write(reproPath, bug.repro_script);
  const payloadFile = resolve("benchmark", bug.payload_path ?? "");
  const payloadText = await Bun.file(payloadFile).text();
  const payloadLines = payloadText.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");

  const env = Object.fromEntries(
    Object.entries(bug.env).map(([k, v]) => [k, v.replace(/\{repo\}/g, repoDir.replace(/\\/g, "/"))]),
  );
  const runOnce = (input: string) =>
    runCandidate(parseCommand(bug.repro_command, { input: resolve(input) }), { cwd: repoDir, env });

  let executions = 0;
  const sigs: FailureSignature[] = [];
  for (let i = 0; i < 3; i++) {
    executions++;
    sigs.push(computeSignature(await runOnce(payloadFile), [repoDir]));
  }
  const first = sigs[0] as FailureSignature;
  const allNone = sigs.every((s) => s.kind === "none");
  const allSame = sigs.every((s) => s.signature_sha256 === first.signature_sha256);

  // No reduction on these paths, so signature integrity does not apply (null, left out of the reduction metrics).
  const unreduced = (verdict: string): BenchmarkEntry => ({
    commit_sha: opts.commitSha,
    timestamp: new Date().toISOString(),
    bug_id: bug.id,
    tool: "nutshell",
    signature_integrity: null,
    executions,
    final_lines: payloadLines.length,
    verdict,
    synthetic: bug.synthetic,
  });

  if (bug.case === "flaky" || (!allNone && !allSame)) {
    // Intermittent: N = 30 trials on the current tree; the first observed failure defines the signature.
    let baseline: FailureSignature | null = sigs.find((s) => s.kind !== "none") ?? null;
    let fails = baseline ? sigs.filter((s) => sameFailure(s, baseline as FailureSignature)).length : 0;
    for (let i = 3; i < 30; i++) {
      executions++;
      const s = computeSignature(await runOnce(payloadFile), [repoDir]);
      if (!baseline && s.kind !== "none") baseline = s;
      if (baseline && sameFailure(s, baseline)) fails++;
    }
    return unreduced(decideVerdict({ culprit: { runs: 30, exact_failures: fails }, parent: null }).status);
  }
  // I2: no stable failure is CANNOT_REPRODUCE, never a flake bound.
  if (allNone) return unreduced("CANNOT_REPRODUCE");

  const ext = extname(payloadFile) || ".txt";
  const check = makeChecker({
    cwd: repoDir,
    cmd: bug.repro_command,
    env,
    libraryRoots: [repoDir],
    baseline: first,
    workDir,
    ext,
  });
  const { lines, stats } = await ddmin(payloadLines, check, { maxRuns: 500 });
  executions += stats.candidates_tested;
  const minPath = resolve(workDir, `minimal${ext}`);
  await Bun.write(minPath, `${lines.join("\n")}\n`);
  executions++;
  const finalSig = computeSignature(await runOnce(minPath), [repoDir]);
  const signatureIntegrity = sameFailure(finalSig, first);

  // I1: the verdict comes from trials via decideVerdict, never assumed from a found culprit.
  let verdictStatus = "NOT_BISECTED";
  if (!bug.synthetic) {
    const bisect = await runBisect({
      repoDir,
      repo: bug.fork_repo ?? bug.upstream_repo,
      goodSha: bug.good_sha,
      badSha: bug.bad_sha,
      baseline: first,
      cmd: bug.repro_command,
      input: minPath,
      libraryRoots: [repoDir],
      env,
      predicate: "tri-state",
    });
    // Bisect and trial runs are not "executions to minimal repro" (FR-12), so they are not counted.
    verdictStatus = bisect.status;
    if (bisect.status === "FOUND" && bisect.culprit_sha) {
      const trial = async (rev: string) => {
        git(repoDir, "checkout", "-q", "--detach", rev);
        let k = 0;
        for (let i = 0; i < DETERMINISTIC_RUNS; i++)
          if (sameFailure(computeSignature(await runOnce(minPath), [repoDir]), first)) k++;
        return { runs: DETERMINISTIC_RUNS, exact_failures: k };
      };
      try {
        const culprit = await trial(bisect.culprit_sha);
        const parent = await trial(`${bisect.culprit_sha}^`);
        verdictStatus = decideVerdict({ culprit, parent }).status;
      } finally {
        git(repoDir, "checkout", "-q", "--detach", bug.bad_sha);
      }
    }
  }

  return {
    commit_sha: opts.commitSha,
    timestamp: new Date().toISOString(),
    bug_id: bug.id,
    tool: "nutshell",
    signature_integrity: signatureIntegrity,
    executions,
    final_lines: lines.length,
    verdict: verdictStatus,
    synthetic: bug.synthetic,
  };
}

/** Invokes benchmark/plain-ddmin-bisect.ts (#23) if implemented; returns null when still a stub (exit 2). */
export async function runBaselineOnBug(
  bug: CorpusBug,
  opts: { corpusPath: string; reposDir: string; commitSha: string },
): Promise<BenchmarkEntry | null> {
  const proc = Bun.spawn(
    [
      "bun",
      "benchmark/plain-ddmin-bisect.ts",
      "--bug",
      bug.id,
      "--corpus",
      opts.corpusPath,
      "--repos-dir",
      opts.reposDir,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code === 2) {
    console.error(`skipping baseline for ${bug.id}: ${stderr.trim() || "plain-ddmin-bisect.ts not implemented yet"}`);
    return null;
  }
  if (code !== 0) {
    throw new Error(`baseline failed on ${bug.id} (exit ${code}): ${stderr.trim()}`);
  }
  const parsed = JSON.parse(stdout) as Partial<BenchmarkEntry>;
  return {
    commit_sha: opts.commitSha,
    timestamp: new Date().toISOString(),
    bug_id: bug.id,
    tool: "baseline",
    signature_integrity: parsed.signature_integrity ?? null,
    executions: Number(parsed.executions ?? 0),
    final_lines: Number(parsed.final_lines ?? 0),
    verdict: String(parsed.verdict ?? "UNKNOWN"),
    synthetic: bug.synthetic,
  };
}

export async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      tool: { type: "string", default: "all" },
      bug: { type: "string" },
      corpus: { type: "string", default: "benchmark/bug_corpus.json" },
      log: { type: "string", default: "benchmark/results_log.json" },
      "repos-dir": { type: "string", default: ".nutshell/bench-repos" },
      markdown: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });

  if (values.help) {
    console.log("usage: bun benchmark/run-benchmark.ts [--tool nutshell|baseline|all] [--bug <id>] [--markdown]");
    return 0;
  }

  if (values.markdown) {
    const log = existsSync(values.log)
      ? ((await Bun.file(values.log).json()) as ResultsLog)
      : { status: "no measurements yet", runs: [] };
    console.log(formatMarkdownTable(log.runs ?? []));
    return 0;
  }

  const tool = values.tool as "nutshell" | "baseline" | "all";
  if (!["nutshell", "baseline", "all"].includes(tool)) {
    console.error(`invalid --tool: ${tool}`);
    return 2;
  }

  const corpus = (await Bun.file(values.corpus).json()) as { bugs: CorpusBug[] };
  const selected = values.bug
    ? corpus.bugs.filter((b) => b.id === values.bug)
    : corpus.bugs.filter((b) => b.role === "primary");
  if (selected.length === 0) {
    console.error("no matching bugs in corpus");
    return 2;
  }

  const commitSha = repoCommitSha();
  const entries: BenchmarkEntry[] = [];
  for (const bug of selected) {
    if (tool === "nutshell" || tool === "all") {
      entries.push(await runNutshellOnBug(bug, { reposDir: values["repos-dir"], commitSha }));
    }
    if (tool === "baseline" || tool === "all") {
      const base = await runBaselineOnBug(bug, {
        corpusPath: values.corpus,
        reposDir: values["repos-dir"],
        commitSha,
      });
      if (base) entries.push(base);
    }
  }

  await appendLogEntries(values.log, entries);
  console.log(JSON.stringify(entries, null, 2));
  return 0;
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));

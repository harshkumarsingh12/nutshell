#!/usr/bin/env bun
/**
 * `bun core/src/cli.ts <command>`: the only entry point the skills call inside the sandbox.
 * Every artifact is validated against its zod contract before it is written.
 */
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { z } from "zod";
import { git, runBisect } from "./bisect-runner.ts";
import { renderBrief } from "./brief.ts";
import { decideVerdict } from "./flake-stats.ts";
import { classify, ddmin, type LedgerEntry, llmBudgetExceeded, makeChecker } from "./reduce.ts";
import { parseCommand, runCandidate } from "./runner.ts";
import { Bisect, FailureSignature, Intake, Reduction, Verdict } from "./schemas.ts";
import { computeSignature, describeSignature, sameFailure } from "./signature.ts";

const commands = {
  intake: "FR-01  record the payload's size and hash in intake.json; print a 20-line preview",
  signature: "FR-02  run the payload, write baseline_signature.json (or CANNOT_REPRODUCE)",
  reduce: "FR-04  --verify one LLM candidate, or --ddmin to a minimal repro + reduction.json",
  bisect: "FR-05  tri-state git bisect between --good and --bad; write bisect.json",
  flake: "FR-06  trials on the culprit and its parent; write verdict.json",
  brief: "FR-07  render brief.md from the JSON artifacts",
} as const;

type Command = keyof typeof commands;

/** Exit codes the skills and the agent rely on. */
export const EXIT = {
  ok: 0,
  error: 1,
  usage: 2,
  cannotReproduce: 3,
  flakyInput: 4,
  budgetRefused: 5,
} as const;

const PREVIEW_LINES = 20;

export function usage(): string {
  const rows = Object.entries(commands).map(([name, text]) => `  ${name.padEnd(10)} ${text}`);
  return [
    "nutshell: put the bug in a nutshell, then prove it",
    "",
    "usage: bun core/src/cli.ts <command> [options]",
    "",
    "commands:",
    ...rows,
    "",
    "common options:",
    "  --repo-dir <dir>     target library checkout (cwd of every run; default .)",
    '  --cmd "<line>"       repro command; {input} = candidate file, {repo} = --repo-dir. No shell.',
    "  --env K=V            extra environment, repeatable; {repo} is substituted (e.g. PYTHONPATH={repo})",
    "  --lib-root <dir>     where library frames live (default --repo-dir), repeatable",
    "  --timeout <ms>       per-run timeout (default 15000)",
    "",
    "examples:",
    '  signature --repo-dir lib --cmd "python repro.py {input}" --env PYTHONPATH={repo} --input payload.md',
    "  reduce --ddmin payload.md --baseline baseline_signature.json --out minimal_repro.md --report reduction.json ...",
    "  bisect --good v1.0 --bad v1.1 --repo owner/name --input minimal_repro.md --baseline baseline_signature.json ...",
    "  flake --culprit <sha> --input minimal_repro.md --baseline baseline_signature.json ...",
    "",
    "exit codes: 0 ok, 2 usage, 3 CANNOT_REPRODUCE, 4 flaky input, 5 LLM candidate refused (budget)",
  ].join("\n");
}

const options = {
  "repo-dir": { type: "string", default: "." },
  cmd: { type: "string" },
  env: { type: "string", multiple: true },
  "lib-root": { type: "string", multiple: true },
  timeout: { type: "string" },
  input: { type: "string" },
  out: { type: "string" },
  runs: { type: "string" },
  baseline: { type: "string" },
  verify: { type: "string" },
  ddmin: { type: "string" },
  original: { type: "string" },
  report: { type: "string" },
  "max-runs": { type: "string", default: "3000" },
  workdir: { type: "string", default: ".nutshell" },
  good: { type: "string" },
  bad: { type: "string" },
  repo: { type: "string" },
  naive: { type: "boolean", default: false },
  culprit: { type: "string" },
  parent: { type: "string" },
  "flaky-runs": { type: "string", default: "40" },
  "no-checkout": { type: "boolean", default: false },
  issue: { type: "string" },
  head: { type: "string" },
  payload: { type: "string" },
  intake: { type: "string" },
  reduction: { type: "string" },
  reproducer: { type: "string" },
  bisect: { type: "string" },
  verdict: { type: "string" },
  "verify-cmd": { type: "string" },
  summary: { type: "string" },
  quiet: { type: "boolean", default: false },
} as const;

type Values = ReturnType<typeof parseArgs<{ options: typeof options; allowPositionals: true }>>["values"];

class UsageError extends Error {}

function need(v: Values, key: keyof Values): string {
  const value = v[key];
  if (typeof value !== "string" || !value) throw new UsageError(`missing --${key}`);
  return value;
}

const sha256 = (data: string) => new Bun.CryptoHasher("sha256").update(data).digest("hex");
const readLines = async (file: string) =>
  (await Bun.file(file).text()).replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");

async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(await Bun.file(file).json());
}

async function writeJson<T>(file: string, schema: z.ZodType<T>, value: T): Promise<void> {
  await Bun.write(file, `${JSON.stringify(schema.parse(value), null, 2)}\n`);
}

/** Run context shared by every command that executes the repro. */
function context(v: Values) {
  const repoDir = resolve(v["repo-dir"] ?? ".");
  const vars = { repo: repoDir.replace(/\\/g, "/") };
  const env = Object.fromEntries(
    (v.env ?? []).map((kv) => {
      const i = kv.indexOf("=");
      if (i < 1) throw new UsageError(`--env expects K=V, got ${kv}`);
      return [kv.slice(0, i), kv.slice(i + 1).replace(/\{repo\}/g, vars.repo)];
    }),
  );
  const libraryRoots = v["lib-root"]?.length ? v["lib-root"].map((r) => resolve(r)) : [repoDir];
  const timeoutMs = v.timeout ? Number(v.timeout) : undefined;
  const cmd = need(v, "cmd").replace(/\{repo\}/g, vars.repo);
  const runOnce = (input: string) =>
    runCandidate(parseCommand(cmd, { input: resolve(input) }), { cwd: repoDir, env, timeoutMs });
  return { repoDir, env, libraryRoots, timeoutMs, cmd, runOnce };
}

const log = (v: Values, msg: string) => {
  if (!v.quiet) console.error(msg);
};

// ── commands ───────────────────────────────────────────────────────────────

async function intake(v: Values): Promise<number> {
  const payload = need(v, "payload");
  const text = await Bun.file(payload).text();
  const lines = text.replace(/\n$/, "").split("\n");
  const record = Intake.parse({
    repo: need(v, "repo"),
    issue_number: Number(need(v, "issue")),
    head_sha: need(v, "head"),
    payload_path: payload,
    payload_bytes: Buffer.byteLength(text),
    payload_lines: lines.length,
    payload_sha256: sha256(text),
  });
  await writeJson(v.out ?? "intake.json", Intake, record);
  // Context offload (FR-01): only metadata and a short preview go back to the model.
  console.log(JSON.stringify({ ...record, preview: lines.slice(0, PREVIEW_LINES) }, null, 2));
  return EXIT.ok;
}

async function signature(v: Values): Promise<number> {
  const ctx = context(v);
  const input = need(v, "input");
  const runs = Number(v.runs ?? 3);
  const sigs: FailureSignature[] = [];
  for (let i = 0; i < runs; i++) sigs.push(computeSignature(await ctx.runOnce(input), ctx.libraryRoots));
  const first = sigs[0] as FailureSignature;
  if (sigs.every((s) => s.kind === "none")) {
    console.log(JSON.stringify({ status: "CANNOT_REPRODUCE", runs }));
    return EXIT.cannotReproduce;
  }
  if (!sigs.every((s) => s.signature_sha256 === first.signature_sha256)) {
    console.log(JSON.stringify({ status: "FLAKY_INPUT", runs, signatures: sigs.map(describeSignature) }));
    return EXIT.flakyInput;
  }
  await writeJson(v.out ?? "baseline_signature.json", FailureSignature, first);
  console.log(JSON.stringify({ status: "OK", runs, signature: describeSignature(first), ...first }, null, 2));
  return EXIT.ok;
}

async function reduce(v: Values): Promise<number> {
  const ctx = context(v);
  const baseline = await readJson(need(v, "baseline"), FailureSignature);
  const workdir = resolve(v.workdir ?? ".nutshell");
  mkdirSync(workdir, { recursive: true });
  const ledgerFile = resolve(workdir, "llm-ledger.jsonl");
  const ledger: LedgerEntry[] = existsSync(ledgerFile)
    ? (await Bun.file(ledgerFile).text())
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

  if (v.verify) {
    // LLM semantic candidate (FR-04 phase 1): code enforces the budget and decides the outcome.
    const refused = llmBudgetExceeded(ledger);
    if (refused) {
      console.log(JSON.stringify({ outcome: "refused", reason: `${refused}; run reduce --ddmin now` }));
      return EXIT.budgetRefused;
    }
    const sig = computeSignature(await ctx.runOnce(v.verify), ctx.libraryRoots);
    const entry: LedgerEntry = {
      file: v.verify,
      outcome: classify(sig, baseline),
      lines: (await readLines(v.verify)).length,
    };
    appendFileSync(ledgerFile, `${JSON.stringify(entry)}\n`);
    console.log(JSON.stringify({ ...entry, observed: describeSignature(sig), candidates_used: ledger.length + 1 }));
    return EXIT.ok;
  }

  const start = need(v, "ddmin");
  const original = v.original ?? start;
  const startLines = await readLines(start);
  const ext = extname(need(v, "out")) || extname(start);
  const inner = makeChecker({ ...ctx, cwd: ctx.repoDir, baseline, workDir: workdir, ext });
  let n = 0;
  const check = async (lines: string[]) => {
    const outcome = await inner(lines);
    n++;
    if (outcome !== "passes")
      log(v, `  candidate ${String(n).padStart(4)}: ${String(lines.length).padStart(5)} lines → ${outcome}`);
    return outcome;
  };
  log(v, `ddmin: ${startLines.length} lines, budget ${v["max-runs"]} runs`);
  const { lines, stats } = await ddmin(startLines, check, { maxRuns: Number(v["max-runs"]) });
  const out = need(v, "out");
  const text = `${lines.join("\n")}\n`;
  await Bun.write(out, text);
  const report = Reduction.parse({
    input_lines_before: (await readLines(original)).length,
    input_lines_after: lines.length,
    llm_candidates_tested: ledger.length,
    candidates_tested: ledger.length + stats.candidates_tested,
    rejected_for_slippage: ledger.filter((e) => e.outcome === "slippage").length + stats.rejected_for_slippage,
    minimality: stats.minimality,
    baseline_signature_sha256: baseline.signature_sha256,
    reproducer_path: out,
    reproducer_sha256: sha256(text),
  });
  await writeJson(v.report ?? "reduction.json", Reduction, report);
  console.log(JSON.stringify(report, null, 2));
  return EXIT.ok;
}

async function bisect(v: Values): Promise<number> {
  const ctx = context(v);
  const result = await runBisect({
    repoDir: ctx.repoDir,
    repo: need(v, "repo"),
    goodSha: need(v, "good"),
    badSha: need(v, "bad"),
    baseline: await readJson(need(v, "baseline"), FailureSignature),
    cmd: ctx.cmd,
    input: resolve(need(v, "input")),
    libraryRoots: ctx.libraryRoots,
    env: ctx.env,
    timeoutMs: ctx.timeoutMs,
    predicate: v.naive ? "naive" : "tri-state",
  });
  for (const s of result.steps) log(v, `  ${s.sha.slice(0, 12)} ${s.outcome.padEnd(4)} ${s.reason}`);
  await writeJson(v.out ?? "bisect.json", Bisect, result);
  console.log(
    JSON.stringify({ status: result.status, culprit_sha: result.culprit_sha, counts: result.counts }, null, 2),
  );
  return EXIT.ok;
}

async function flake(v: Values): Promise<number> {
  const ctx = context(v);
  const baseline = await readJson(need(v, "baseline"), FailureSignature);
  const input = need(v, "input");
  const runs = Number(v.runs ?? 10);
  const flakyRuns = Number(v["flaky-runs"]);
  const trial = async (n: number) => {
    let k = 0;
    for (let i = 0; i < n; i++)
      if (sameFailure(computeSignature(await ctx.runOnce(input), ctx.libraryRoots), baseline)) k++;
    return k;
  };

  let culprit = { runs, exact_failures: 0 };
  let parent: { runs: number; exact_failures: number } | null = null;
  const branch = v["no-checkout"] ? null : git(ctx.repoDir, "rev-parse", "--abbrev-ref", "HEAD");
  const original = branch === "HEAD" ? git(ctx.repoDir, "rev-parse", "HEAD") : branch;
  try {
    if (!v["no-checkout"]) git(ctx.repoDir, "checkout", "-q", "--detach", need(v, "culprit"));
    culprit.exact_failures = await trial(runs);
    if (culprit.exact_failures < runs && flakyRuns > runs) {
      // Intermittent: widen to N = flaky-runs for a tighter interval.
      culprit = { runs: flakyRuns, exact_failures: culprit.exact_failures + (await trial(flakyRuns - runs)) };
    }
    log(v, `culprit: ${culprit.exact_failures}/${culprit.runs} exact-signature failures`);
    if (!v["no-checkout"]) {
      git(ctx.repoDir, "checkout", "-q", "--detach", v.parent ?? `${need(v, "culprit")}^`);
      parent = { runs, exact_failures: await trial(runs) };
      log(v, `parent:  ${parent.exact_failures}/${parent.runs} exact-signature failures`);
    }
  } finally {
    if (original) git(ctx.repoDir, "checkout", "-q", original);
  }
  const verdict = decideVerdict({ culprit, parent });
  await writeJson(v.out ?? "verdict.json", Verdict, verdict);
  console.log(JSON.stringify(verdict, null, 2));
  return EXIT.ok;
}

async function brief(v: Values): Promise<number> {
  const md = renderBrief({
    intake: await readJson(need(v, "intake"), Intake),
    signature: await readJson(need(v, "baseline"), FailureSignature),
    reduction: await readJson(need(v, "reduction"), Reduction),
    reproducer: await Bun.file(need(v, "reproducer")).text(),
    bisect: await readJson(need(v, "bisect"), Bisect),
    verdict: await readJson(need(v, "verdict"), Verdict),
    verifyCommand: need(v, "verify-cmd"),
    summary: need(v, "summary"),
  });
  const out = v.out ?? "brief.md";
  mkdirSync(dirname(resolve(out)), { recursive: true });
  await Bun.write(out, md);
  console.log(md);
  return EXIT.ok;
}

const handlers: Record<Command, (v: Values) => Promise<number>> = { intake, signature, reduce, bisect, flake, brief };

export async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(usage());
    return EXIT.ok;
  }
  if (!(cmd in handlers)) {
    console.error(`unknown command: ${cmd}\n\n${usage()}`);
    return EXIT.usage;
  }
  try {
    const { values } = parseArgs({ args: rest, options, allowPositionals: true, strict: true });
    return await handlers[cmd as Command](values);
  } catch (e) {
    if (e instanceof UsageError || (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) {
      console.error(`${(e as Error).message}\n\nrun: bun core/src/cli.ts --help`);
      return EXIT.usage;
    }
    console.error(`error: ${(e as Error).message}`);
    return EXIT.error;
  }
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));

import { parseCommand, type RunResult, runCandidate } from "./runner.ts";
import type { Bisect, FailureSignature } from "./schemas.ts";
import { computeSignature, sameFailure } from "./signature.ts";

/** Exit codes `git bisect run` understands; kept so the predicate stays compatible with it. */
export const BISECT_EXIT = { good: 0, bad: 1, skip: 125 } as const;

export type BisectOutcome = keyof typeof BISECT_EXIT;

/**
 * FR-05: tri-state predicate (ADR 0002). bad iff the exact baseline signature; good iff a clean exit 0;
 * anything else (ImportError on an old commit, setup failure, other crash, timeout) is skip.
 * `naive` is the exit-code-only predicate of the plain baseline (FR-12): any failure is bad.
 */
export function classifyCommit(
  run: RunResult,
  baseline: FailureSignature,
  libraryRoots: string[],
  predicate: "tri-state" | "naive" = "tri-state",
): { outcome: BisectOutcome; signature: FailureSignature } {
  const signature = computeSignature(run, libraryRoots);
  if (signature.kind === "none") return { outcome: "good", signature };
  if (predicate === "naive" || sameFailure(signature, baseline)) return { outcome: "bad", signature };
  return { outcome: "skip", signature };
}

export interface BisectOptions {
  repoDir: string;
  /** owner/name, recorded in bisect.json */
  repo: string;
  goodSha: string;
  badSha: string;
  baseline: FailureSignature;
  /** Repro command with `{input}`; runs with cwd = repoDir. */
  cmd: string;
  input: string;
  libraryRoots: string[];
  env?: Record<string, string>;
  timeoutMs?: number;
  predicate?: "tri-state" | "naive";
}

export function git(repoDir: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-C", repoDir, ...args]);
  const out = `${r.stdout.toString()}${r.stderr.toString()}`;
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")} failed: ${out.trim()}`);
  return out.trim();
}

/** `git bisect` subcommands report "cannot bisect more" with a non-zero exit; the output is the answer. */
function bisectStep(repoDir: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-C", repoDir, "bisect", ...args]);
  return `${r.stdout.toString()}${r.stderr.toString()}`;
}

const FIRST_BAD = /^([0-9a-f]{40}) is the first '?bad'? commit/m;
const ONLY_SKIPPED = /There are only 'skip'ped commits left to test/;
/** Newer git quotes the term ("The first 'bad' commit"), older git does not; accept both, as FIRST_BAD does. */
const COULD_BE_ANY = /The first '?bad'? commit could be any of:/;

/** FR-05: the 40-hex SHAs git lists after "The first bad commit could be any of:". */
export function parseCandidateShas(out: string): string[] {
  const m = COULD_BE_ANY.exec(out);
  if (!m) return [];
  const shas: string[] = [];
  for (const line of out.slice(m.index + m[0].length).split(/\r?\n/)) {
    const m = line.trim().match(/^[0-9a-f]{40}$/);
    if (m) shas.push(m[0]);
    else if (shas.length > 0) break;
  }
  return shas;
}

/**
 * FR-05: drive `git bisect` between good and bad with the tri-state predicate, recording every tested commit.
 * Both endpoints are checked first; if they do not behave as claimed the result is NOT_BISECTED, never a guess.
 * The repo is left on its original HEAD.
 */
export async function runBisect(opts: BisectOptions): Promise<Bisect> {
  const { repoDir, baseline, libraryRoots } = opts;
  const predicate = opts.predicate ?? "tri-state";
  const goodSha = git(repoDir, "rev-parse", `${opts.goodSha}^{commit}`);
  const badSha = git(repoDir, "rev-parse", `${opts.badSha}^{commit}`);
  const branch = git(repoDir, "rev-parse", "--abbrev-ref", "HEAD");
  const original = branch === "HEAD" ? git(repoDir, "rev-parse", "HEAD") : branch;
  const steps: Bisect["steps"] = [];

  const testHead = async () => {
    const sha = git(repoDir, "rev-parse", "HEAD");
    const run = await runCandidate(parseCommand(opts.cmd, { input: opts.input }), {
      cwd: repoDir,
      env: opts.env,
      timeoutMs: opts.timeoutMs,
    });
    const { outcome, signature } = classifyCommit(run, baseline, libraryRoots, predicate);
    const reason =
      outcome === "bad"
        ? predicate === "naive"
          ? "non-zero exit"
          : "exact baseline signature"
        : outcome === "good"
          ? "exit 0"
          : `different failure: ${signature.exception_type ?? signature.kind}${signature.normalized_message ? `: ${signature.normalized_message}` : ""}`.slice(
              0,
              200,
            );
    steps.push({
      sha,
      outcome,
      reason,
      signature_sha256: signature.kind === "none" ? null : signature.signature_sha256,
    });
    return outcome;
  };

  const result = (status: Bisect["status"], culprit: string | null, candidates: string[] = []): Bisect => ({
    repo: opts.repo,
    good_sha: goodSha,
    bad_sha: badSha,
    culprit_sha: culprit,
    status,
    candidate_shas: candidates,
    steps,
    counts: {
      good: steps.filter((s) => s.outcome === "good").length,
      bad: steps.filter((s) => s.outcome === "bad").length,
      skip: steps.filter((s) => s.outcome === "skip").length,
    },
  });

  try {
    git(repoDir, "checkout", "-q", "--detach", badSha);
    const badOutcome = await testHead();
    git(repoDir, "checkout", "-q", "--detach", goodSha);
    const goodOutcome = await testHead();
    if (badOutcome !== "bad" || goodOutcome !== "good") return result("NOT_BISECTED", null);

    let out = bisectStep(repoDir, "start", badSha, goodSha);
    for (let guard = 0; guard < 1000; guard++) {
      const m = out.match(FIRST_BAD);
      if (m) return result("FOUND", m[1] as string);
      if (ONLY_SKIPPED.test(out)) return result("INCONCLUSIVE_SKIPPED", null, parseCandidateShas(out));
      out = bisectStep(repoDir, await testHead());
    }
    throw new Error(`bisect did not terminate: ${out.trim()}`);
  } finally {
    Bun.spawnSync(["git", "-C", repoDir, "bisect", "reset", "--quiet"]);
    Bun.spawnSync(["git", "-C", repoDir, "checkout", "-q", original]);
  }
}

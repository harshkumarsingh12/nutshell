import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classifyCommit, parseCandidateShas, runBisect } from "../src/bisect-runner.ts";
import { runCandidate } from "../src/runner.ts";
import { Bisect } from "../src/schemas.ts";
import { computeSignature } from "../src/signature.ts";
import { run, traceback } from "./helpers.ts";

const PY = process.platform === "win32" ? "python" : "python3";
const hasPython = Bun.which(PY) !== null;

const root = "/r";
const baseline = computeSignature(run({ stderr: traceback(root, "'x'", "KeyError") }), [root]);

describe("FR-05 tri-state predicate", () => {
  test("FR-05: Given a commit where the reproducer dies with ImportError, When it is tested, Then it is marked skip (exit 125), not bad", () => {
    const r = run({ stderr: traceback(root, "cannot import name 'parse'", "ImportError") });
    expect(classifyCommit(r, baseline, [root]).outcome).toBe("skip");
    expect(classifyCommit(r, baseline, [root], "naive").outcome).toBe("bad");
  });

  test("bad iff the exact baseline signature, good iff exit 0", () => {
    expect(classifyCommit(run({ stderr: traceback(root, "'x'", "KeyError", 3) }), baseline, [root]).outcome).toBe(
      "bad",
    );
    expect(classifyCommit(run({ exitCode: 0 }), baseline, [root]).outcome).toBe("good");
    expect(classifyCommit(run({ exitCode: null, timedOut: true }), baseline, [root]).outcome).toBe("skip");
  });

  test("parseCandidateShas reads the list in both the older unquoted and the newer quoted git format", () => {
    const a = "a".repeat(40);
    const b = "b".repeat(40);
    const out = (head: string) =>
      `There are only 'skip'ped commits left to test.\n${head}\n${a}\n${b}\nWe cannot bisect more!\n`;
    expect(parseCandidateShas(out("The first bad commit could be any of:"))).toEqual([a, b]);
    expect(parseCandidateShas(out("The first 'bad' commit could be any of:"))).toEqual([a, b]);
    expect(parseCandidateShas("Bisecting: 3 revisions left to test after this\n")).toEqual([]);
  });
});

/**
 * Synthetic history: c0 good, c1-c5 broken differently (AttributeError: the API the repro uses is missing),
 * c6 restores it (good), c7 introduces the real bug (KeyError), c8-c10 unrelated. True culprit: c7.
 */
const commits: [string, string][] = [
  ["c0 good", "def parse(t):\n    return t.split()\n"],
  ...[1, 2, 3, 4, 5].map((i): [string, string] => [
    `c${i} refactor in progress`,
    `def parse_v${i}(t):\n    return t\n`,
  ]),
  ["c6 restore parse", "def parse(t):\n    return t.split()\n"],
  ["c7 culprit", "def parse(t):\n    return {}['x'] if 'trigger' in t else t.split()\n"],
  ...[8, 9, 10].map((i): [string, string] => [
    `c${i} unrelated`,
    `def parse(t):\n    return {}['x'] if 'trigger' in t else t.split()\n# change ${i}\n`,
  ]),
];

describe("FR-05 tri-state bisect on a real git history", () => {
  let repoDir = "";
  const shas: string[] = [];
  const amb: string[] = [];
  let input = "";
  let realBaseline = baseline;
  const cmd = `${PY} repro.py {input}`;

  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), "nutshell-bisect-"));
    repoDir = join(dir, "lib");
    input = join(dir, "payload.txt");
    writeFileSync(input, "some text with trigger inside\n");
    const g = (...a: string[]) => {
      const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=", ...a], {
        cwd: repoDir,
      });
      if (r.exitCode !== 0) throw new Error(r.stderr.toString());
      return r.stdout.toString().trim();
    };
    Bun.spawnSync(["git", "init", "-q", "-b", "main", repoDir]);
    writeFileSync(join(repoDir, "repro.py"), "import sys, lib\nlib.parse(open(sys.argv[1]).read())\n");
    for (const [msg, src] of commits) {
      writeFileSync(join(repoDir, "lib.py"), src);
      g("add", "-A");
      g("commit", "-q", "-m", msg);
      shas.push(g("rev-parse", "HEAD"));
    }
    // Side branch where the culprit comes straight after the broken commits: nothing between can be tested.
    g("checkout", "-q", "-b", "amb", shas[0] as string);
    for (const [msg, src] of [commits[1], commits[2], commits[7]] as [string, string][]) {
      writeFileSync(join(repoDir, "lib.py"), src);
      g("add", "-A");
      g("commit", "-q", "-m", `amb ${msg}`);
      amb.push(g("rev-parse", "HEAD"));
    }
    g("checkout", "-q", "main");
    const r = await runCandidate([PY, "repro.py", input], { cwd: repoDir });
    realBaseline = computeSignature(r, [repoDir]);
  });

  const opts = () => ({
    repoDir,
    repo: "test/lib",
    goodSha: shas[0] as string,
    badSha: shas[10] as string,
    baseline: realBaseline,
    cmd,
    input,
    libraryRoots: [repoDir],
  });

  test.skipIf(!hasPython)(
    "FR-05: Given a history where the culprit is C and older commits raise AttributeError, When bisect runs, Then the culprit is C and a naive exit-code bisect returns a different commit",
    async () => {
      expect(realBaseline.exception_type).toBe("KeyError");
      const tri = await runBisect(opts());
      expect(tri.status).toBe("FOUND");
      expect(tri.culprit_sha).toBe(shas[7] as string);
      expect(tri.candidate_shas).toEqual([]);
      expect(Bisect.safeParse(tri).success).toBe(true);

      const naive = await runBisect({ ...opts(), predicate: "naive" });
      expect(naive.status).toBe("FOUND");
      expect(naive.culprit_sha).not.toBe(shas[7] as string);
    },
    60_000,
  );

  test.skipIf(!hasPython)(
    "FR-05: Given any bisect, When it ends, Then bisect.json counts good, bad and skip steps and the repo is back on its branch",
    async () => {
      const b = await runBisect(opts());
      expect(b.counts.good + b.counts.bad + b.counts.skip).toBe(b.steps.length);
      expect(b.counts.good).toBeGreaterThanOrEqual(1);
      expect(b.counts.bad).toBeGreaterThanOrEqual(1);
      const head = Bun.spawnSync(["git", "-C", repoDir, "rev-parse", "--abbrev-ref", "HEAD"]).stdout.toString().trim();
      expect(head).toBe("main");
    },
    60_000,
  );

  test.skipIf(!hasPython)(
    "FR-05: Given skips make the culprit ambiguous, When bisect ends, Then status is INCONCLUSIVE_SKIPPED, not a guessed SHA",
    async () => {
      const b = await runBisect({ ...opts(), goodSha: shas[0] as string, badSha: amb[2] as string });
      expect(b.status).toBe("INCONCLUSIVE_SKIPPED");
      expect(b.culprit_sha).toBeNull();
      expect(b.counts.skip).toBeGreaterThanOrEqual(1);
      expect(b.candidate_shas.length).toBeGreaterThan(0);
      expect(b.candidate_shas).toContain(amb[2] as string);
      for (const s of b.candidate_shas) expect(amb).toContain(s);
      expect(Bisect.safeParse(b).success).toBe(true);
    },
    60_000,
  );

  test.skipIf(!hasPython)(
    "FR-05: Given the good endpoint also fails, When bisect runs, Then it is NOT_BISECTED",
    async () => {
      const b = await runBisect({ ...opts(), goodSha: shas[8] as string });
      expect(b.status).toBe("NOT_BISECTED");
      expect(b.culprit_sha).toBeNull();
    },
  );
});

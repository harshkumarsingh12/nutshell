import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { plainBisect, plainDdmin, runBaselineBug } from "../../benchmark/plain-ddmin-bisect.ts";
import {
  appendLogEntries,
  type BenchmarkEntry,
  type CorpusBug,
  compareMetric,
  formatMarkdownTable,
  runBaselineOnBug,
} from "../../benchmark/run-benchmark.ts";
import { ddmin } from "../src/reduce.ts";

const PY = process.platform === "win32" ? "python" : "python3";
const hasPython = Bun.which(PY) !== null;
const BASELINE_CLI = fileURLToPath(new URL("../../benchmark/plain-ddmin-bisect.ts", import.meta.url));

const sample = (overrides: Partial<BenchmarkEntry>): BenchmarkEntry => ({
  commit_sha: "abc123def456",
  timestamp: "2026-12-12T10:00:00.000Z",
  bug_id: "bug-1",
  tool: "nutshell",
  signature_integrity: true,
  executions: 42,
  final_lines: 5,
  verdict: "DETERMINISTIC_PROVEN",
  synthetic: false,
  ...overrides,
});

describe("FR-12 baseline benchmark", () => {
  test("FR-12: Given a corpus run, When logged, Then each entry has commit SHA, timestamp, bug ID, tool, signature integrity, sandbox executions, final line count and verdict", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nutshell-bench-"));
    const logPath = join(dir, "results_log.json");
    const entry = sample({});
    const log = await appendLogEntries(logPath, [entry]);
    expect(log.status).toBe("measured");
    expect(log.runs).toHaveLength(1);
    const saved = log.runs[0];
    expect(saved?.commit_sha).toBe("abc123def456");
    expect(saved?.timestamp).toBe("2026-12-12T10:00:00.000Z");
    expect(saved?.bug_id).toBe("bug-1");
    expect(saved?.tool).toBe("nutshell");
    expect(saved?.signature_integrity).toBe(true);
    expect(saved?.executions).toBe(42);
    expect(saved?.final_lines).toBe(5);
    expect(saved?.verdict).toBe("DETERMINISTIC_PROVEN");
  });

  test("FR-12: Given the plain baseline, When it reduces, Then it accepts any non-zero exit (that is the point of the comparison)", async () => {
    // Slippage trap: [open] + trigger + [close] raises the original bug; [close] alone raises a different error.
    const input = ["[open]", ...Array.from({ length: 30 }, (_, i) => `filler ${i}`), "trigger", "[close]"];
    const classify = (lines: string[]) => {
      const hasOpen = lines.includes("[open]");
      const hasClose = lines.includes("[close]");
      const hasTrigger = lines.includes("trigger");
      if (hasOpen && hasTrigger && hasClose) return "keeps-signature" as const;
      if (hasOpen !== hasClose) return "slippage" as const; // mismatched tag = different non-zero crash
      return "passes" as const;
    };

    const baseline = await plainDdmin(input, async (lines) => classify(lines) !== "passes", { maxRuns: 500 });
    expect(baseline.minimality).toBe("locally-1-minimal");
    // Plain exit-code ddmin shrinks into the smaller slippage crash (1 line) instead of keeping the original bug.
    expect(baseline.lines).toHaveLength(1);
    expect(classify(baseline.lines)).toBe("slippage");

    const guarded = await ddmin(input, async (lines) => classify(lines), { maxRuns: 500 });
    expect(guarded.lines).toEqual(["[open]", "trigger", "[close]"]);
    expect(classify(guarded.lines)).toBe("keeps-signature");
  });

  test("FR-12: Given a tight budget, When plainDdmin runs out, Then minimality is budget-exhausted", async () => {
    const input = Array.from({ length: 64 }, (_, i) => (i === 10 || i === 50 ? "NEED" : `line ${i}`));
    const res = await plainDdmin(input, async (lines) => lines.filter((l) => l === "NEED").length === 2, {
      maxRuns: 4,
    });
    expect(res.minimality).toBe("budget-exhausted");
    expect(res.executions).toBe(4);
  });

  test.skipIf(!hasPython)(
    "FR-12: Given a history with broken intermediate commits, When plainBisect runs on exit != 0, Then it never skips and names the earlier broken commit",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "nutshell-plain-bisect-"));
      const repoDir = join(dir, "lib");
      const input = join(dir, "payload.txt");
      writeFileSync(input, "trigger\n");

      const g = (...args: string[]) => {
        const r = Bun.spawnSync(
          ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=", ...args],
          {
            cwd: repoDir,
          },
        );
        if (r.exitCode !== 0) throw new Error(r.stderr.toString());
        return r.stdout.toString().trim();
      };

      Bun.spawnSync(["git", "init", "-q", "-b", "main", repoDir]);
      writeFileSync(join(repoDir, "repro.py"), "import sys, lib\nlib.parse(open(sys.argv[1]).read())\n");
      const versions = [
        ["c0 good", "def parse(t):\n    return t\n"],
        ["c1 api missing", "def parse_v1(t):\n    return t\n"],
        ["c2 api missing", "def parse_v2(t):\n    return t\n"],
        ["c3 api missing", "def parse_v3(t):\n    return t\n"],
        ["c4 api missing", "def parse_v4(t):\n    return t\n"],
        ["c5 restore api", "def parse(t):\n    return t\n"],
        ["c6 true culprit", "def parse(t):\n    if 'trigger' in t:\n        raise KeyError('x')\n"],
      ] as const;
      const shas: string[] = [];
      for (const [msg, src] of versions) {
        writeFileSync(join(repoDir, "lib.py"), src);
        g("add", "-A");
        g("commit", "-q", "-m", msg);
        shas.push(g("rev-parse", "HEAD"));
      }

      const res = await plainBisect({
        repoDir,
        goodSha: shas[0] as string,
        badSha: shas[6] as string,
        cmd: `${PY} repro.py {input}`,
        input,
      });
      expect(res.status).toBe("FOUND");
      // Without skip, exit-code-only bisect treats c1..c4 (AttributeError) as bad instead of c6 (KeyError).
      expect(res.culprit_sha).toBe(shas[1] as string);
      expect(res.culprit_sha).not.toBe(shas[6] as string);
      expect(res.steps.every((s) => s.outcome === "good" || s.outcome === "bad")).toBe(true);
      expect(g("rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    },
    60_000,
  );

  test.skipIf(!hasPython)(
    "FR-12: Given a corpus with a slippage-trap bug and a passing bug, When plain-ddmin-bisect.ts runs, Then its output is consumable by run-benchmark.ts and handles all bugs in one command",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "nutshell-baseline-cli-"));
      const reposDir = join(dir, "repos");
      const workDir = join(dir, "work");
      const repoDir = join(reposDir, "slip-1");

      const g = (...args: string[]) => {
        const r = Bun.spawnSync(
          ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=", ...args],
          {
            cwd: repoDir,
          },
        );
        if (r.exitCode !== 0) throw new Error(r.stderr.toString());
        return r.stdout.toString().trim();
      };

      Bun.spawnSync(["git", "init", "-q", "-b", "main", repoDir]);
      const libVersions = [
        "def run(t):\n    return t\n",
        [
          "def run(t):",
          "    lines = t.splitlines()",
          "    if ('[open]' in lines) != ('[close]' in lines):",
          "        raise ValueError('unbalanced tag')",
          "    if '[open]' in lines and 'trigger' in lines and '[close]' in lines:",
          "        raise RuntimeError('real bug')",
          "",
        ].join("\n"),
      ];
      const shas: string[] = [];
      for (const [i, src] of libVersions.entries()) {
        writeFileSync(join(repoDir, "slipmod.py"), src);
        g("add", "-A");
        g("commit", "-q", "-m", `c${i}`);
        shas.push(g("rev-parse", "HEAD"));
      }

      writeFileSync(
        join(dir, "slip.txt"),
        `${["[open]", "pad 1", "pad 2", "pad 3", "trigger", "[close]"].join("\n")}\n`,
      );
      writeFileSync(join(dir, "clean.txt"), "nothing bad here\n");

      const bugs: CorpusBug[] = [
        {
          id: "slip-1",
          role: "primary",
          case: "slippage-trap",
          upstream_repo: "test/slip",
          fork_repo: null,
          payload_path: "slip.txt",
          good_sha: shas[0] as string,
          bad_sha: shas[1] as string,
          repro_command: `${PY} repro.py {input}`,
          repro_script: "import sys, slipmod\nslipmod.run(open(sys.argv[1], encoding='utf-8').read())\n",
          env: { PYTHONPATH: "{repo}" },
          expected_exception: "RuntimeError: real bug",
          synthetic: false,
        },
        {
          id: "clean-1",
          role: "primary",
          case: "flaky",
          upstream_repo: "test/clean",
          fork_repo: null,
          payload_path: "clean.txt",
          good_sha: shas[0] as string,
          bad_sha: shas[1] as string,
          repro_command: `${PY} repro.py {input}`,
          repro_script: "import sys\nopen(sys.argv[1]).read()\n",
          env: {},
          expected_exception: "RuntimeError: never happens",
          synthetic: true,
        },
      ];
      const corpusPath = join(dir, "corpus.json");
      writeFileSync(corpusPath, JSON.stringify({ bugs }, null, 2));

      // 1. Direct integration with run-benchmark.ts's runBaselineOnBug consumer.
      const entry = await runBaselineOnBug(bugs[0] as CorpusBug, {
        corpusPath,
        reposDir,
        commitSha: "deadbeef1234",
      });
      expect(entry).not.toBeNull();
      expect(entry?.tool).toBe("baseline");
      expect(entry?.bug_id).toBe("slip-1");
      expect(entry?.signature_integrity).toBe(false); // slipped to ValueError instead of RuntimeError
      expect(entry?.final_lines).toBe(1);
      expect(entry?.executions).toBeGreaterThan(1);
      expect(entry?.verdict).toBe("FOUND");

      // 2. Clean/non-failing bug returns CANNOT_REPRODUCE with null signature_integrity.
      const cleanRes = await runBaselineBug(bugs[1] as CorpusBug, {
        corpusDir: dir,
        reposDir,
        workBaseDir: workDir,
      });
      expect(cleanRes.verdict).toBe("CANNOT_REPRODUCE");
      expect(cleanRes.signature_integrity).toBeNull();
      expect(cleanRes.executions).toBe(1);
      // The runner must keep that null, or an unreduced run counts as a signature-integrity failure.
      const cleanEntry = await runBaselineOnBug(bugs[1] as CorpusBug, {
        corpusPath,
        reposDir,
        commitSha: "deadbeef1234",
      });
      expect(cleanEntry?.verdict).toBe("CANNOT_REPRODUCE");
      expect(cleanEntry?.signature_integrity).toBeNull();

      // 3. Running without --bug executes every primary corpus bug in one command.
      const proc = Bun.spawnSync([
        process.execPath,
        BASELINE_CLI,
        "--corpus",
        corpusPath,
        "--repos-dir",
        reposDir,
        "--work-dir",
        workDir,
      ]);
      expect(proc.exitCode).toBe(0);
      const all = JSON.parse(proc.stdout.toString()) as { bug_id: string; verdict: string }[];
      expect(all.map((r) => r.bug_id)).toEqual(["slip-1", "clean-1"]);
      expect(all.map((r) => r.verdict)).toEqual(["FOUND", "CANNOT_REPRODUCE"]);
    },
    60_000,
  );

  test("FR-12: Given runs with and without a reduction, When the table renders, Then integrity and means cover only reduced runs", () => {
    const runs: BenchmarkEntry[] = [
      sample({ bug_id: "bug-1", tool: "nutshell", signature_integrity: true, executions: 50, final_lines: 5 }),
      sample({
        bug_id: "bug-3",
        tool: "nutshell",
        signature_integrity: null,
        executions: 30,
        final_lines: 2201,
        verdict: "FLAKY_BOUNDED",
        synthetic: true,
      }),
      sample({ bug_id: "bug-1", tool: "baseline", signature_integrity: false, executions: 25, final_lines: 1 }),
    ];
    const md = formatMarkdownTable(runs);
    expect(md).toContain("[MEASURED]");
    expect(md).toContain("1/1 (100%)");
    expect(md).toContain("0/1 (0%)");
    expect(md).toContain("| 50.0 `[MEASURED]` |");
    expect(md).toContain("SYNTHETIC");
  });

  test("FR-12: Given the baseline ties or wins on a metric, When reported, Then the tie or loss is shown as is", () => {
    expect(compareMetric(10, 10, false)).toBe("tie");
    expect(compareMetric(50, 25, false)).toBe("baseline");
    const runs: BenchmarkEntry[] = [
      sample({ bug_id: "bug-1", tool: "nutshell", executions: 50, final_lines: 5 }),
      sample({ bug_id: "bug-1", tool: "baseline", executions: 25, final_lines: 5 }),
    ];
    const md = formatMarkdownTable(runs);
    expect(md).toContain("| baseline |");
    expect(md).toContain("| tie |");
  });
});

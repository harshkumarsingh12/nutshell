import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FailureSignature, Reduction } from "../src/schemas.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const SKILLS_DIR = resolve(ROOT, "skills");
const PY = process.platform === "win32" ? "python" : "python3";
const hasPython = Bun.which(PY) !== null;

function parseFrontmatter(text: string): { keys: string[]; fields: Record<string, string> } {
  const normalized = text.replace(/\r\n/g, "\n");
  expect(normalized.startsWith("---\n")).toBe(true);
  // Issue #13: no blank line after the opening ---.
  expect(normalized.startsWith("---\n\n")).toBe(false);
  const end = normalized.indexOf("\n---\n", 4);
  expect(end).toBeGreaterThan(4);
  const block = normalized.slice(4, end);
  const keys: string[] = [];
  const fields: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    expect(m).not.toBeNull();
    const k = m?.[1] as string;
    keys.push(k);
    fields[k] = m?.[2] as string;
  }
  return { keys, fields };
}

describe("FR-02..FR-04 skill frontmatter and CLI alignment (#13)", () => {
  test("every skill SKILL.md has frontmatter with name and description only and no blank line after ---", async () => {
    const dirs = readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(dirs).toEqual(["failure-signature", "flake-confidence", "slippage-guarded-shrink"]);
    for (const dir of dirs) {
      const text = await Bun.file(join(SKILLS_DIR, dir, "SKILL.md")).text();
      const { keys, fields } = parseFrontmatter(text);
      expect(keys).toEqual(["name", "description"]);
      expect(fields.name).toBe(dir);
      expect((fields.description ?? "").length).toBeGreaterThan(20);
    }
  });

  test.skipIf(!hasPython)(
    "every command documented in failure-signature and slippage-guarded-shrink runs as written against core/src/cli.ts",
    async () => {
      const work = mkdtempSync(join(tmpdir(), "nutshell-skill-"));
      const repo = join(work, "target");
      const workdir = join(work, ".nutshell");
      Bun.spawnSync(["git", "init", "-q", "-b", "main", repo]);
      writeFileSync(
        join(repo, "tiny.py"),
        [
          "def parse(text):",
          "    lines = text.splitlines()",
          "    if 'SLIP' in lines and 'BOOM' not in lines:",
          "        raise ValueError('wrong error')",
          "    if 'BOOM' in lines:",
          "        raise KeyError('boom')",
          "",
        ].join("\n"),
      );
      writeFileSync(join(repo, "repro.py"), "import sys, tiny\ntiny.parse(open(sys.argv[1]).read())\n");
      const payload = join(work, "payload.txt");
      writeFileSync(payload, `${["header", "filler 1", "SLIP", "BOOM", "filler 2"].join("\n")}\n`);
      const candidateOk = join(work, "cand_ok.txt");
      writeFileSync(candidateOk, `${["SLIP", "BOOM"].join("\n")}\n`);
      const candidateSlip = join(work, "cand_slip.txt");
      writeFileSync(candidateSlip, "SLIP\n");
      const candidatePass = join(work, "cand_pass.txt");
      writeFileSync(candidatePass, "header\n");

      const runCli = (...args: string[]) => {
        const r = Bun.spawnSync([process.execPath, CLI, ...args], { cwd: work });
        return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
      };

      const baseFlags = ["--repo-dir", repo, "--cmd", `${PY} repro.py {input}`, "--env", "PYTHONPATH={repo}"];

      // failure-signature SKILL.md command
      const sigRes = runCli(
        "signature",
        ...baseFlags,
        "--input",
        payload,
        "--runs",
        "3",
        "--out",
        "baseline_signature.json",
      );
      expect(sigRes.code).toBe(0);
      const baseline = FailureSignature.parse(await Bun.file(join(work, "baseline_signature.json")).json());
      expect(baseline.exception_type).toBe("KeyError");

      // slippage-guarded-shrink SKILL.md Phase 1: --verify
      const v1 = runCli(
        "reduce",
        "--verify",
        candidateOk,
        ...baseFlags,
        "--baseline",
        "baseline_signature.json",
        "--workdir",
        workdir,
      );
      expect(v1.code).toBe(0);
      expect(JSON.parse(v1.out).outcome).toBe("keeps-signature");

      const v2 = runCli(
        "reduce",
        "--verify",
        candidateSlip,
        ...baseFlags,
        "--baseline",
        "baseline_signature.json",
        "--workdir",
        workdir,
      );
      expect(v2.code).toBe(0);
      expect(JSON.parse(v2.out).outcome).toBe("slippage");

      const v3 = runCli(
        "reduce",
        "--verify",
        candidatePass,
        ...baseFlags,
        "--baseline",
        "baseline_signature.json",
        "--workdir",
        workdir,
      );
      expect(v3.code).toBe(0);
      expect(JSON.parse(v3.out).outcome).toBe("passes");

      // 2 consecutive misses (v2 + v3) → exit 5 budget refused
      const v4 = runCli(
        "reduce",
        "--verify",
        candidateOk,
        ...baseFlags,
        "--baseline",
        "baseline_signature.json",
        "--workdir",
        workdir,
      );
      expect(v4.code).toBe(5);

      // slippage-guarded-shrink SKILL.md Phase 2: --ddmin
      const dd = runCli(
        "reduce",
        "--ddmin",
        candidateOk,
        ...baseFlags,
        "--baseline",
        "baseline_signature.json",
        "--original",
        payload,
        "--out",
        "minimal_repro.txt",
        "--report",
        "reduction.json",
        "--workdir",
        workdir,
      );
      expect(dd.code).toBe(0);
      const red = Reduction.parse(await Bun.file(join(work, "reduction.json")).json());
      expect(red.input_lines_before).toBe(5);
      expect(red.input_lines_after).toBe(1);
      expect(red.llm_candidates_tested).toBe(3);
      expect(red.rejected_for_slippage).toBeGreaterThanOrEqual(1);
      expect(red.minimality).toBe("locally-1-minimal");
      expect(await Bun.file(join(work, "minimal_repro.txt")).text()).toBe("BOOM\n");
    },
    30_000,
  );
});

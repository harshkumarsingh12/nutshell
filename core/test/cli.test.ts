import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Bisect, FailureSignature, Intake, Reduction, Verdict } from "../src/schemas.ts";

const PY = process.platform === "win32" ? "python" : "python3";
const hasPython = Bun.which(PY) !== null;
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const fwd = (p: string) => p.replace(/\\/g, "/");

let work = "";
let repo = "";
const shas: string[] = [];

function cli(...args: string[]) {
  const r = Bun.spawnSync([process.execPath, CLI, ...args], { cwd: work });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

const read = <T>(file: string, schema: { parse: (x: unknown) => T }) =>
  Bun.file(join(work, file))
    .json()
    .then((j) => schema.parse(j));

/** c0 good, c1 introduces a KeyError when a line says "trigger", c2 unrelated. */
beforeAll(() => {
  if (!hasPython) return;
  work = mkdtempSync(join(tmpdir(), "nutshell-cli-"));
  repo = join(work, "lib");
  Bun.spawnSync(["git", "init", "-q", "-b", "main", repo]);
  const g = (...a: string[]) =>
    Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=", ...a], { cwd: repo })
      .stdout.toString()
      .trim();
  const versions = [
    "def load(text):\n    return [l.split('=') for l in text.splitlines()]\n",
    "def load(text):\n    out = {}\n    for l in text.splitlines():\n        if l == 'trigger':\n            return out['missing']\n    return out\n",
    "def load(text):\n    out = {}\n    for l in text.splitlines():\n        if l == 'trigger':\n            return out['missing']\n    return out\n# docs\n",
  ];
  for (const [i, src] of versions.entries()) {
    writeFileSync(join(repo, "minilib.py"), src);
    g("add", "-A");
    g("commit", "-q", "-m", `c${i}`);
    shas.push(g("rev-parse", "HEAD"));
  }
  writeFileSync(join(work, "repro.py"), "import sys, minilib\nminilib.load(open(sys.argv[1]).read())\n");
  const payload = Array.from({ length: 300 }, (_, i) => (i === 150 ? "trigger" : `key${i} = value${i}`));
  writeFileSync(join(work, "payload.txt"), `${payload.join("\n")}\n`);
  // A repro that alternates between two different failures, for the flaky-input check.
  writeFileSync(
    join(work, "alternating.py"),
    "import os\np='count.txt'\nn=int(open(p).read()) if os.path.exists(p) else 0\nopen(p,'w').write(str(n+1))\nraise (KeyError if n % 2 else ValueError)('x')\n",
  );
});

const common = () => [
  "--repo-dir",
  repo,
  "--cmd",
  `${PY} ${fwd(join(work, "repro.py"))} {input}`,
  "--env",
  "PYTHONPATH={repo}",
];

describe.skipIf(!hasPython)("CLI end to end on a real git history", () => {
  test("FR-01: intake records size and hash and prints at most 20 preview lines", async () => {
    const r = cli("intake", "--repo", "t/lib", "--issue", "1", "--head", shas[2] as string, "--payload", "payload.txt");
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).preview).toHaveLength(20);
    expect((await read("intake.json", Intake)).payload_lines).toBe(300);
  });

  test("FR-01..FR-07: signature → reduce → bisect → flake → brief", async () => {
    expect(cli("signature", ...common(), "--input", "payload.txt").code).toBe(0);
    const sig = await read("baseline_signature.json", FailureSignature);
    expect(sig.exception_type).toBe("KeyError");
    expect(sig.top_frames).toEqual(["minilib:load"]);

    const red = cli(
      "reduce",
      ...common(),
      "--ddmin",
      "payload.txt",
      "--baseline",
      "baseline_signature.json",
      "--out",
      "minimal.txt",
      "--report",
      "reduction.json",
      "--quiet",
    );
    expect(red.code).toBe(0);
    const reduction = await read("reduction.json", Reduction);
    expect([reduction.input_lines_before, reduction.input_lines_after]).toEqual([300, 1]);
    expect(reduction.minimality).toBe("locally-1-minimal");
    expect(await Bun.file(join(work, "minimal.txt")).text()).toBe("trigger\n");

    const bis = cli(
      "bisect",
      ...common(),
      "--repo",
      "t/lib",
      "--good",
      shas[0] as string,
      "--bad",
      shas[2] as string,
      "--input",
      "minimal.txt",
      "--baseline",
      "baseline_signature.json",
      "--quiet",
    );
    expect(bis.code).toBe(0);
    expect((await read("bisect.json", Bisect)).culprit_sha).toBe(shas[1] as string);

    const fl = cli(
      "flake",
      ...common(),
      "--culprit",
      shas[1] as string,
      "--input",
      "minimal.txt",
      "--baseline",
      "baseline_signature.json",
      "--quiet",
    );
    expect(fl.code).toBe(0);
    expect((await read("verdict.json", Verdict)).status).toBe("DETERMINISTIC_PROVEN");

    const br = cli(
      "brief",
      "--intake",
      "intake.json",
      "--baseline",
      "baseline_signature.json",
      "--reduction",
      "reduction.json",
      "--reproducer",
      "minimal.txt",
      "--bisect",
      "bisect.json",
      "--verdict",
      "verdict.json",
      "--verify-cmd",
      "python repro.py minimal.txt",
      "--summary",
      "A line reading trigger crashes load.",
    );
    expect(br.code).toBe(0);
    const md = await Bun.file(join(work, "brief.md")).text();
    expect(md).toContain(reduction.reproducer_sha256);
    expect(md).toContain(shas[1] as string);
  }, 120_000);

  test("FR-02: Given a run that exits 0, When the baseline step runs, Then the result is CANNOT_REPRODUCE (exit 3)", () => {
    writeFileSync(join(work, "clean.txt"), "key = value\n");
    const r = cli("signature", ...common(), "--input", "clean.txt");
    expect(r.code).toBe(3);
    expect(JSON.parse(r.out).status).toBe("CANNOT_REPRODUCE");
  });

  test("FR-02: Given 3 baseline runs with different signatures, When the baseline step runs, Then it reports flaky input (exit 4)", () => {
    const r = cli("signature", "--repo-dir", work, "--cmd", `${PY} alternating.py {input}`, "--input", "payload.txt");
    expect(r.code).toBe(4);
    expect(JSON.parse(r.out).status).toBe("FLAKY_INPUT");
  });

  test("FR-04: Given 2 consecutive missed LLM candidates, When a third is proposed, Then code refuses it (exit 5)", () => {
    writeFileSync(join(work, "miss.txt"), "key = value\n");
    const verify = () =>
      cli(
        "reduce",
        ...common(),
        "--verify",
        "miss.txt",
        "--baseline",
        "baseline_signature.json",
        "--workdir",
        ".llm-test",
      );
    expect(verify().code).toBe(0);
    expect(verify().code).toBe(0);
    const third = verify();
    expect(third.code).toBe(5);
    expect(JSON.parse(third.out).outcome).toBe("refused");
  });

  test("usage errors exit 2 with a hint", () => {
    const r = cli("bisect", "--repo-dir", repo);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--help");
  });
});

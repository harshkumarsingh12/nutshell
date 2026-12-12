import { describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { parseCommand, RUN_MEMORY_MB, RUN_TIMEOUT_MS, runCandidate } from "../src/runner.ts";

const linux = process.platform === "linux";
const cwd = tmpdir();
const bun = process.execPath;

describe("NFR-01 sandbox runner", () => {
  test("NFR-01: defaults are 15 s and 512 MB", () => {
    expect(RUN_TIMEOUT_MS).toBe(15_000);
    expect(RUN_MEMORY_MB).toBe(512);
  });

  test("captures exit code and output of a normal run", async () => {
    const r = await runCandidate([bun, "-e", "console.error('boom'); process.exit(3)"], { cwd, memoryMb: 8192 });
    expect(r.exitCode).toBe(3);
    expect(r.timedOut).toBe(false);
    expect(r.stderr).toContain("boom");
  });

  test("NFR-01: Given a candidate that sleeps forever, When run, Then it is killed at the timeout and timedOut is true", async () => {
    const r = await runCandidate([bun, "-e", "setInterval(() => {}, 1000)"], { cwd, timeoutMs: 500, memoryMb: 8192 });
    expect(r.timedOut).toBe(true);
    expect(r.exitCode).toBeNull();
    expect(r.durationMs).toBeLessThan(5000);
  });

  // A grandchild holding stdout open would make the read hang forever unless the whole group dies.
  test.skipIf(!linux)(
    "NFR-01: Given a candidate that spawns children, When it times out, Then the whole process group is killed",
    async () => {
      const r = await runCandidate(["sh", "-c", "sleep 60 & sleep 60"], { cwd, timeoutMs: 500 });
      expect(r.timedOut).toBe(true);
      expect(r.durationMs).toBeLessThan(5000);
    },
    10_000,
  );

  test.skipIf(!linux || !Bun.which("python3"))(
    "NFR-01: Given a candidate that allocates 2 GB, When run, Then it fails under the 512 MB cap",
    async () => {
      const r = await runCandidate(["python3", "-c", "x = bytearray(2 * 1024**3)"], { cwd });
      expect(r.exitCode).not.toBe(0);
      expect(r.stderr).toContain("MemoryError");
    },
  );

  test("parseCommand splits on spaces, honours quotes and substitutes {input}", () => {
    expect(parseCommand('python "my repro.py" {input} --x', { input: "/tmp/p.txt" })).toEqual([
      "python",
      "my repro.py",
      "/tmp/p.txt",
      "--x",
    ]);
  });
});

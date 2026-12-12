import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendLogEntries,
  type BenchmarkEntry,
  compareMetric,
  formatMarkdownTable,
} from "../../benchmark/run-benchmark.ts";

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

  // Needs benchmark/plain-ddmin-bisect.ts (#23).
  test.todo(
    "FR-12: Given the plain baseline, When it reduces, Then it accepts any non-zero exit (that is the point of the comparison)",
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

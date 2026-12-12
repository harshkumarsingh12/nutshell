import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

interface CorpusEntry {
  id: string;
  role: string;
  case: string;
  upstream_repo: string;
  good_sha: string;
  bad_sha: string;
  repro_command: string;
  expected_exception: string;
  setup_minutes: number;
  license: string;
  synthetic: boolean;
}

const corpusPath = resolve(import.meta.dir, "../../benchmark/bug_corpus.json");

describe("FR-11 fixture and fork setup", () => {
  test("FR-11: Given benchmark/bug_corpus.json, When validated, Then every entry has repo, good SHA, bad SHA, repro command, expected exception, setup time and license", async () => {
    const data = (await Bun.file(corpusPath).json()) as { bugs: CorpusEntry[] };
    expect(Array.isArray(data.bugs)).toBe(true);
    for (const b of data.bugs) {
      expect(b.upstream_repo).toMatch(/^[^/]+\/[^/]+$/);
      expect(b.good_sha).toMatch(/^[0-9a-f]{40}$/);
      expect(b.bad_sha).toMatch(/^[0-9a-f]{40}$/);
      expect(b.repro_command.length).toBeGreaterThan(0);
      expect(b.expected_exception.length).toBeGreaterThan(0);
      expect(b.setup_minutes).toBeLessThan(30);
      expect(b.license.length).toBeGreaterThan(0);
      expect(typeof b.synthetic).toBe("boolean");
    }
  });

  test("FR-11: Given the corpus, When checked, Then it has 3 primary bugs, 3 reserves, one slippage trap and one flaky case (or a SYNTHETIC flaky fixture labelled as such)", async () => {
    const data = (await Bun.file(corpusPath).json()) as { bugs: CorpusEntry[] };
    const primaries = data.bugs.filter((b) => b.role === "primary");
    const reserves = data.bugs.filter((b) => b.role === "reserve");
    expect(primaries).toHaveLength(3);
    expect(reserves).toHaveLength(3);
    expect(data.bugs.some((b) => b.case === "slippage-trap")).toBe(true);
    const flaky = data.bugs.find((b) => b.case === "flaky");
    expect(flaky).toBeDefined();
    expect(typeof flaky?.synthetic).toBe("boolean");
  });
});

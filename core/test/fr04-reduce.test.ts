import { describe, expect, test } from "bun:test";
import {
  type CandidateCheck,
  type CandidateOutcome,
  ddmin,
  type LedgerEntry,
  llmBudgetExceeded,
  MAX_LLM_CANDIDATES,
} from "../src/reduce.ts";

const big = (n: number, needles: Record<number, string>) =>
  Array.from({ length: n }, (_, i) => needles[i] ?? `filler line ${i}`);

/** Fails like the baseline iff both BAD lines are present; only one of them = a different failure (slippage). */
const twoLineBug: CandidateCheck = async (lines) => {
  const a = lines.includes("BAD-A");
  const b = lines.includes("BAD-B");
  if (a && b) return "keeps-signature";
  return a || b ? "slippage" : "passes";
};

describe("FR-04 hybrid reduction", () => {
  test("FR-04: Given ddmin finished within budget, When reported, Then minimality is locally-1-minimal and removing any single line loses the signature", async () => {
    const input = big(2400, { 700: "BAD-A", 1900: "BAD-B" });
    const { lines, stats } = await ddmin(input, twoLineBug, { maxRuns: 5000 });
    expect(lines).toEqual(["BAD-A", "BAD-B"]);
    expect(stats.minimality).toBe("locally-1-minimal");
    for (let i = 0; i < lines.length; i++) {
      expect(await twoLineBug(lines.filter((_, j) => j !== i))).not.toBe("keeps-signature");
    }
  });

  test("FR-04: Given any reduction, When it finishes, Then it counts candidates_tested and rejected_for_slippage", async () => {
    const { stats } = await ddmin(big(500, { 10: "BAD-A", 480: "BAD-B" }), twoLineBug, { maxRuns: 5000 });
    expect(stats.candidates_tested).toBeGreaterThan(1);
    expect(stats.rejected_for_slippage).toBeGreaterThan(0); // halves holding only one BAD line are slippage
  });

  test("FR-03: Given a smaller candidate that fails differently, When ddmin runs, Then it is never accepted", async () => {
    // Any input with BAD-A alone is a *smaller* failing input, but with a different signature.
    const seen: string[][] = [];
    const check: CandidateCheck = async (lines) => {
      seen.push(lines);
      return twoLineBug(lines);
    };
    const { lines } = await ddmin(big(64, { 3: "BAD-A", 60: "BAD-B" }), check, { maxRuns: 5000 });
    expect(lines).toContain("BAD-B");
  });

  test("Given a tight budget, When ddmin runs out, Then minimality is budget-exhausted and the result still reproduces", async () => {
    const { lines, stats } = await ddmin(big(2400, { 5: "BAD-A", 2300: "BAD-B" }), twoLineBug, { maxRuns: 6 });
    expect(stats.minimality).toBe("budget-exhausted");
    expect(stats.candidates_tested).toBe(6);
    expect(await twoLineBug(lines)).toBe("keeps-signature");
  });

  test("Given an input that does not reproduce, When ddmin starts, Then it refuses", async () => {
    expect(ddmin(["fine"], twoLineBug, { maxRuns: 10 })).rejects.toThrow(/does not reproduce/);
  });

  test("FR-04: Given 2 consecutive LLM misses, When the semantic phase runs, Then it stops and ddmin starts", () => {
    const e = (outcome: CandidateOutcome): LedgerEntry => ({ file: "c.txt", outcome, lines: 10 });
    expect(llmBudgetExceeded([e("keeps-signature"), e("slippage")])).toBeNull();
    expect(llmBudgetExceeded([e("keeps-signature"), e("slippage"), e("passes")])).toMatch(/consecutive/);
  });

  test("FR-04: Given 8 LLM candidates already tested, When another is proposed, Then code refuses it", () => {
    const ledger = Array.from(
      { length: MAX_LLM_CANDIDATES },
      (): LedgerEntry => ({
        file: "c.txt",
        outcome: "keeps-signature",
        lines: 5,
      }),
    );
    expect(llmBudgetExceeded(ledger)).toMatch(/budget/);
  });

  test.todo(
    "FR-04: Given the LLM proposes zero valid candidates, When reduction runs, Then ddmin still runs on the original input",
  );
});

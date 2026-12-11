import { describe, expect, test } from "bun:test";
import { decideVerdict, exactOneSidedUpper, fisherExact, ruleOfThree, wilson95 } from "../src/flake-stats.ts";
import { Verdict } from "../src/schemas.ts";

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

describe("FR-06 flake verdict", () => {
  test("FR-06: Given 10/10 exact failures on the culprit and 10/10 passes on the parent, When decided, Then DETERMINISTIC_PROVEN with Fisher two-sided p = 1.083e-5 (one-sided 5.413e-6)", () => {
    const v = decideVerdict({ culprit: { runs: 10, exact_failures: 10 }, parent: { runs: 10, exact_failures: 0 } });
    expect(v.status).toBe("DETERMINISTIC_PROVEN");
    expect(v.fisher_p?.sided).toBe("two");
    expect(v.fisher_p?.value.toExponential(3)).toBe("1.083e-5");
    expect(fisherExact(10, 10, 0, 10, "one").toExponential(3)).toBe("5.413e-6");
    expect(Verdict.safeParse(v).success).toBe(true);
  });

  test("FR-06: Given 6/40 failures, When decided, Then FLAKY_BOUNDED with Wilson 95% [0.0706, 0.2907]", () => {
    const v = decideVerdict({ culprit: { runs: 40, exact_failures: 6 }, parent: { runs: 10, exact_failures: 0 } });
    expect(v.status).toBe("FLAKY_BOUNDED");
    expect(v.interval?.method).toBe("wilson");
    expect([r4(v.interval?.lower ?? -1), r4(v.interval?.upper ?? -1)]).toEqual([0.0706, 0.2907]);
  });

  test("FR-06: Given 0/30 failures, When decided, Then the upper bound is exact one-sided 0.0950 or Rule of Three 0.1000, the method is named, and the word fixed never appears", () => {
    const v = decideVerdict({ culprit: { runs: 30, exact_failures: 0 }, parent: null });
    expect(v.status).toBe("FLAKY_BOUNDED");
    expect(v.interval?.method).toBe("exact-one-sided");
    expect(r4(v.interval?.upper ?? -1)).toBe(0.095);
    expect(r4(exactOneSidedUpper(30))).toBe(0.095);
    expect(r4(ruleOfThree(30))).toBe(0.1);
    expect(v.notes).toContain("Rule of Three");
    expect(JSON.stringify(v).toLowerCase()).not.toContain("fixed");
  });

  test("FR-06: Given 10/10 Wilson, When computed, Then the interval is [0.7225, 1.0000]", () => {
    const { lower, upper } = wilson95(10, 10);
    expect([r4(lower), r4(upper)]).toEqual([0.7225, 1]);
  });

  test("I2: Given 10/10 failures but no parent trials, When decided, Then deterministic is not claimed", () => {
    const v = decideVerdict({ culprit: { runs: 10, exact_failures: 10 }, parent: null });
    expect(v.status).toBe("FLAKY_BOUNDED");
  });

  test("I2: Given a parent that also fails, When decided, Then the attribution is flagged as uncertain", () => {
    const v = decideVerdict({ culprit: { runs: 10, exact_failures: 10 }, parent: { runs: 10, exact_failures: 2 } });
    expect(v.status).toBe("FLAKY_BOUNDED");
    expect(v.notes).toContain("uncertain");
  });

  test("no verdict text ever says fixed", () => {
    for (const [k, n] of [
      [0, 10],
      [0, 40],
      [3, 40],
      [10, 10],
    ] as const) {
      const v = decideVerdict({ culprit: { runs: n, exact_failures: k }, parent: { runs: 10, exact_failures: 0 } });
      expect(v.notes.toLowerCase()).not.toMatch(/fixed|resolved|no longer occurs/);
    }
  });
});

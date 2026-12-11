import { describe, test } from "bun:test";

describe("FR-06 flake verdict", () => {
  test.todo(
    "FR-06: Given 10/10 exact failures on the culprit and 10/10 passes on the parent, When decided, Then DETERMINISTIC_PROVEN with Fisher two-sided p = 1.083e-5 (one-sided 5.413e-6)",
  );
  test.todo("FR-06: Given 6/40 failures, When decided, Then FLAKY_BOUNDED with Wilson 95% [0.0706, 0.2907]");
  test.todo(
    "FR-06: Given 0/30 failures, When decided, Then the upper bound is exact one-sided 0.0950 or Rule of Three 0.1000, the method is named, and the word fixed never appears",
  );
  test.todo("FR-06: Given 10/10 Wilson, When computed, Then the interval is [0.7225, 1.0000]");
});

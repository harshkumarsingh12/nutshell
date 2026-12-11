import { describe, test } from "bun:test";

describe("FR-03 slippage rejection", () => {
  test.todo(
    "FR-03: Given a baseline KeyError in lib.parse, When a candidate raises IndexError in lib.parse, Then it is rejected and rejected_for_slippage increments",
  );
  test.todo("FR-03: Given a candidate that exits non-zero with no traceback, When verified, Then it is rejected");
  test.todo(
    "FR-03: Given a candidate that times out, When verified, Then its kind is timeout and it is rejected unless the baseline was a timeout",
  );
  test.todo("FR-03: Given signatures from different normalizer versions, When compared, Then they never match");
});

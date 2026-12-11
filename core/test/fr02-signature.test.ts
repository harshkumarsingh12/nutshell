import { describe, test } from "bun:test";

describe("FR-02 baseline repro and FailureSignature", () => {
  test.todo(
    "FR-02: Given the same crash run from two different working directories, When signatures are computed, Then the signature_sha256 values are equal",
  );
  test.todo(
    "FR-02: Given hex addresses, absolute paths, line numbers and timestamps in a traceback, When normalized, Then none of them appear in the signature",
  );
  test.todo("FR-02: Given a run that exits 0, When the baseline step runs, Then the result is CANNOT_REPRODUCE");
  test.todo(
    "FR-02: Given 3 baseline runs with different signatures, When the baseline step runs, Then it reports flaky input and hands off to FR-06",
  );
});

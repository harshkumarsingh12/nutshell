import { describe, test } from "bun:test";

describe("FR-05 tri-state bisect with skip", () => {
  test.todo(
    "FR-05: Given a commit where the reproducer dies with ImportError, When it is tested, Then it is marked skip (exit 125), not bad",
  );
  test.todo(
    "FR-05: Given a history where the culprit is C and older commits raise AttributeError, When bisect runs, Then the culprit is C and a naive exit-code bisect returns a different commit",
  );
  test.todo(
    "FR-05: Given skips make the culprit ambiguous, When bisect ends, Then status is INCONCLUSIVE_SKIPPED with the range, not a guessed SHA",
  );
  test.todo("FR-05: Given any bisect, When it ends, Then bisect.json counts good, bad and skip steps");
});

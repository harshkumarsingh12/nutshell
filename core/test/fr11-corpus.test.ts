import { describe, test } from "bun:test";

describe("FR-11 fixture and fork setup", () => {
  test.todo(
    "FR-11: Given benchmark/bug_corpus.json, When validated, Then every entry has repo, good SHA, bad SHA, repro command, expected exception, setup time and license",
  );
  test.todo(
    "FR-11: Given the corpus, When checked, Then it has 3 primary bugs, 3 reserves, one slippage trap and one flaky case (or a SYNTHETIC flaky fixture labelled as such)",
  );
});

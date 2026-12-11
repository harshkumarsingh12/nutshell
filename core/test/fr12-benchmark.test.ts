import { describe, test } from "bun:test";

describe("FR-12 baseline benchmark", () => {
  test.todo(
    "FR-12: Given a corpus run, When logged, Then each entry has commit SHA, timestamp, bug ID, tool, signature integrity, sandbox executions, final line count and verdict",
  );
  test.todo(
    "FR-12: Given the plain baseline, When it reduces, Then it accepts any non-zero exit (that is the point of the comparison)",
  );
  test.todo("FR-12: Given the baseline ties or wins on a metric, When reported, Then the tie or loss is shown as is");
});

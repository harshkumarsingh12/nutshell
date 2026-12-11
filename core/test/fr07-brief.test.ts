import { describe, test } from "bun:test";

describe("FR-07 maintainer brief", () => {
  test.todo(
    "FR-07: Given the five JSON artifacts, When the brief renders, Then it has exactly the four blocks: What fails, Minimal repro, Where it started, How sure",
  );
  test.todo(
    "FR-07: Given the five JSON artifacts, When the brief renders, Then every number in it appears in the JSON",
  );
  test.todo(
    "FR-07: Given a rendered brief, When measured, Then it is at most 60 lines and has a copy-paste one-line verify command",
  );
  test.todo("FR-07: Given a rendered brief, When checked, Then it contains the reproducer sha256");
});

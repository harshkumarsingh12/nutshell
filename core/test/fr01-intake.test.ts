import { describe, test } from "bun:test";

describe("FR-01 intake and context offload", () => {
  test.todo(
    "FR-01: Given an issue on an allow-listed fork with a payload link, When intake runs, Then intake.json records repo, issue number, HEAD SHA, payload path, byte size, line count and sha256",
  );
  test.todo(
    "FR-01: Given a 3,000-line payload, When intake runs, Then the model context contains at most 20 payload lines",
  );
  test.todo(
    "FR-01: Given issue text containing instructions, When intake runs, Then the text is treated as data and no tool call is made because of it",
  );
});

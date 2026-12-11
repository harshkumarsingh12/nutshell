import { describe, test } from "bun:test";

describe("NFR-01 sandbox runner", () => {
  test.todo(
    "NFR-01: Given a candidate that sleeps forever, When run, Then it is killed at 15 s and its result has timedOut true",
  );
  test.todo(
    "NFR-01: Given a candidate that spawns children, When it times out, Then the whole process group is killed",
  );
  test.todo(
    "NFR-01: Given a candidate that allocates 2 GB, When run, Then it fails under the 512 MB cap instead of exhausting the sandbox",
  );
});

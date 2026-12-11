import { expect, test } from "bun:test";
import { violations } from "./check-commit-msg.ts";

test("NFR-06: AI trailers and signatures are rejected, human co-authors are not", () => {
  expect(violations("feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>")).toHaveLength(1);
  expect(violations("feat: x\n\nco-authored-by: dependabot[bot] <x@y>")).toHaveLength(1);
  expect(violations("docs: y\n\nGenerated with some tool")).toHaveLength(1);
  expect(violations("docs: y 🤖")).toHaveLength(1);
  expect(violations("feat: x\n\nCo-authored-by: Sristee <s@example.com>")).toHaveLength(0);
  expect(violations("feat: x\n# Co-Authored-By: Claude (git comment line)")).toHaveLength(0);
});

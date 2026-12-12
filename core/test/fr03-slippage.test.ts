import { describe, expect, test } from "bun:test";
import { computeSignature, sameFailure } from "../src/signature.ts";
import { run, traceback } from "./helpers.ts";

const root = "/src/lib";
const baseline = computeSignature(run({ stderr: traceback(root, "'x'", "KeyError") }), [root]);

describe("FR-03 slippage rejection", () => {
  test("FR-03: Given a baseline KeyError in lib.parse, When a candidate raises IndexError in lib.parse, Then it is rejected", () => {
    const candidate = computeSignature(run({ stderr: traceback(root, "list index out of range", "IndexError") }), [
      root,
    ]);
    expect(sameFailure(candidate, baseline)).toBe(false);
  });

  test("FR-03: Given the same exception with only a different line number or count in the message, When verified, Then it matches", () => {
    const shrunk = computeSignature(run({ stderr: traceback(root, "'x'", "KeyError", 7) }), [root]);
    expect(sameFailure(shrunk, baseline)).toBe(true);
  });

  test("FR-03: Given a candidate that exits non-zero with no traceback, When verified, Then it is rejected", () => {
    const candidate = computeSignature(run({ exitCode: 1, stderr: "Segmentation fault" }), [root]);
    expect(candidate.kind).toBe("exit_code");
    expect(sameFailure(candidate, baseline)).toBe(false);
  });

  test("FR-03: Given a candidate that times out, When verified, Then its kind is timeout and it is rejected unless the baseline was a timeout", () => {
    const t = computeSignature(run({ exitCode: null, timedOut: true }), [root]);
    expect(t.kind).toBe("timeout");
    expect(sameFailure(t, baseline)).toBe(false);
    expect(sameFailure(t, computeSignature(run({ exitCode: null, timedOut: true })))).toBe(true);
  });

  test("FR-03: Given signatures from different normalizer versions, When compared, Then they never match", () => {
    expect(sameFailure({ ...baseline, normalizer_version: "0" }, baseline)).toBe(false);
  });

  test("FR-03: Given the same exception raised from different library frames, When verified, Then it is rejected", () => {
    const other = traceback(root, "'x'", "KeyError").replace("in parse_block", "in parse_inline");
    expect(sameFailure(computeSignature(run({ stderr: other }), [root]), baseline)).toBe(false);
  });
});

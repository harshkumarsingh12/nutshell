import { describe, expect, test } from "bun:test";
import { FailureSignature } from "../src/schemas.ts";
import { computeSignature, normalizeMessage, parseTraceback, sameFailure } from "../src/signature.ts";
import { run, traceback } from "./helpers.ts";

describe("FR-02 baseline repro and FailureSignature", () => {
  test("FR-02: Given the same crash run from two different working directories, When signatures are computed, Then the signature_sha256 values are equal", () => {
    const a = computeSignature(run({ stderr: traceback("/tmp/a/lib", "'x'", "KeyError", 10) }), ["/tmp/a/lib"]);
    const b = computeSignature(run({ stderr: traceback("C:\\work\\b\\lib", "'x'", "KeyError", 99) }), [
      "C:\\work\\b\\lib",
    ]);
    expect(a.signature_sha256).toBe(b.signature_sha256);
    expect(a.top_frames).toEqual(["examplelib:load", "examplelib.parser:parse", "examplelib.parser:parse_block"]);
    expect(FailureSignature.safeParse(a).success).toBe(true);
  });

  test("FR-02: Given hex addresses, absolute paths, line numbers and timestamps in a traceback, When normalized, Then none of them appear in the signature", () => {
    const msg = normalizeMessage(
      "bad node <Node at 0x7f3a2b> in /home/u/x/file.txt line 2412 at 2026-12-12T01:02:03Z tmpab12cd C:\\Users\\me\\f.py",
    );
    expect(msg).toBe("bad node <Node at <ADDR>> in <PATH> line <N> at <TS> <TMP> <PATH>");
  });

  test("FR-02: Given a Windows path with doubled backslashes (Python repr), When normalized, Then it becomes one placeholder", () => {
    expect(normalizeMessage("can't open file 'C:\\\\Users\\\\me\\\\repro.py': [Errno 2]")).toBe(
      "can't open file '<PATH>': [Errno <N>]",
    );
  });

  test("FR-02: Given a run that exits 0, When the baseline step runs, Then the result is CANNOT_REPRODUCE", () => {
    const s = computeSignature(run({ exitCode: 0 }));
    expect(s.kind).toBe("none");
    expect(sameFailure(s, s)).toBe(false); // a clean exit never counts as a reproduced failure
  });

  test("parses the final exception of a chained traceback", () => {
    const chained = `${traceback("/r", "first", "ValueError")}\nDuring handling of the above exception, another exception occurred:\n\n${traceback("/r", "'k'", "KeyError")}`;
    expect(parseTraceback(chained)?.exceptionType).toBe("KeyError");
  });

  test("keeps only the class name of a dotted exception", () => {
    const s = computeSignature(run({ stderr: traceback("/r", "boom", "yaml.scanner.ScannerError") }), ["/r"]);
    expect(s.exception_type).toBe("ScannerError");
  });
});

import type { RunResult } from "./runner.ts";
import type { FailureSignature } from "./schemas.ts";

/** Bump when normalization rules change; signatures from different versions never compare equal. */
export const NORMALIZER_VERSION = "1";

/**
 * FR-02: turn a raw run into a FailureSignature. Strips hex addresses, absolute paths, line numbers,
 * timestamps and temp-dir names; keeps exception type, normalized message and the top-3 library frames.
 */
export function computeSignature(_run: RunResult, _libraryRoots: string[]): FailureSignature {
  throw new Error("not implemented: FR-02");
}

/** FR-03: same failure iff hashes and normalizer versions match. A non-zero exit alone never matches. */
export function sameFailure(_a: FailureSignature, _b: FailureSignature): boolean {
  throw new Error("not implemented: FR-03");
}

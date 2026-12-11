#!/usr/bin/env bun
/**
 * FR-12 baseline (issue #20): the honest "plain script" comparison. Exit-code-only ddmin and `git bisect run`
 * on "exit != 0". No FailureSignature, no slippage check, no skip, no flake bounds.
 *
 *   bun benchmark/plain-ddmin-bisect.ts --bug <id>
 */
if (import.meta.main) {
  console.error("not implemented: FR-12 (issue #20)");
  process.exit(2);
}

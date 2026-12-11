# ADR 0002: Tri-state bisect predicate

- Status: Accepted
- Date: 2026-12-12
- Spec: FR-05

## Context

The original spec bisected on "the reproducer fails". A reproducer written against HEAD often dies differently on old
commits: `ImportError` for a module that did not exist yet, `AttributeError` for a renamed function, a build failure.
An exit-code bisect marks those commits *bad*, walks backwards past the real regression, and names the wrong culprit.

## Decision

`git bisect run` gets a predicate with three outcomes:

| Outcome | Condition | Exit code to git |
|---|---|---|
| bad | signature hash equals the baseline `signature_sha256` | 1 |
| good | the run exits 0 | 0 |
| skip | anything else: other exception, timeout, setup failure | 125 |

Every step is written to `bisect.json` with its outcome and reason; the skip count appears in the brief. If skips leave
more than one candidate, the status is `INCONCLUSIVE_SKIPPED` with the range, never a guess.

## Consequences

- Correct culprits on histories where the API moved. The slippage-trap bug (#19) shows the difference against the
  exit-code baseline (FR-12).
- Bisect can end inconclusive. That is the honest outcome (I2).
- A "good" commit is any clean exit, so a reproducer that silently stops exercising the code path looks good. Mitigation:
  the reducer keeps the assertion that reaches the failing frames, and the brief names the frames.

---
name: flake-confidence
description: Use after bisect, or whenever runs disagree. Runs repeated trials on the culprit and its parent and turns the counts into a verdict - DETERMINISTIC_PROVEN, FLAKY_BOUNDED (Wilson 95% interval or upper bound) - computed by code. Never declares a bug fixed.
---

# Flake confidence (FR-06)

## Commands

```bash
bun /opt/nutshell/core/src/cli.ts flake \
  --repo-dir <target checkout> --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" \
  --culprit <culprit_sha from bisect.json> --input minimal_repro.<ext> \
  --baseline baseline_signature.json --runs 10 --flaky-runs 40 --out verdict.json
```

`--parent` defaults to `<culprit>^`. With no culprit (flaky input, no bisect), add `--no-checkout` to run the current
tree only. The command restores the original branch when it finishes.

The command runs 10 trials on each commit first. If the culprit is not 10/10 exact failures or the parent is not
10/10 clean passes, it continues to 30-40 trials and computes a bound.

## Reading `verdict.json`

| status                     | What you say                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `DETERMINISTIC_PROVEN`     | "Fails 10/10 at the culprit with the exact signature and passes 10/10 at its parent", plus `fisher_p` with its `sided` value  |
| `FLAKY_BOUNDED`, 0 < k < N | "Fails k/N; 95% Wilson interval [lower, upper]"                                                                               |
| `FLAKY_BOUNDED`, k = 0     | "No failures in N runs; the failure rate is at most `upper` (95%, method)". Name the method: exact one-sided or Rule of Three |

## Hard rules

- Never write "fixed", "resolved" or "no longer occurs". Zero failures in N runs is an upper bound, not a fix.
- Copy numbers from `verdict.json`. Never round them differently or compute your own.
- Only exact-signature failures count. Other crashes are not failures of this bug.

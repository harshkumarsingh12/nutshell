# Epistemic labels

Every public number carries exactly one label (NFR-04). The label says how much the reader should trust it.

| Label | Means | Example |
|---|---|---|
| `[DESIGN]` | A property of how the system is built. True by construction, not by experiment. | "per-run timeout 15 s `[DESIGN]`" |
| `[TARGET]` | What we are aiming for. Not yet observed. | "minimal repro under 20 lines `[TARGET]`" |
| `[MEASURED]` | Observed by running the code, with a pointer to the log or command that produced it. | "2,412 → 9 lines on bug #1 `[MEASURED]` (benchmark/results_log.json, run 3)" |

Extra marker: **`SYNTHETIC`**. The input or bug was made by us, not found in the wild. It can combine with a label:
"6/40 failures on the SYNTHETIC flaky fixture `[MEASURED]`".

## Rules

1. A `[MEASURED]` number cites its source: a `benchmark/results_log.json` entry, a CI run, or a command anyone can rerun.
2. A number moves from `[TARGET]` to `[MEASURED]` only in the PR that adds its log entry.
3. Ties with the plain-script baseline are reported as ties.
4. Statistical bounds name their method: Wilson 95%, Rule of Three (3/N), or exact one-sided (1 − 0.05^(1/N)).
5. When in doubt, use the weaker label.

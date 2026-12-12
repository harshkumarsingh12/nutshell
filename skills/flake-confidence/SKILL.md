---
name: flake-confidence
description: Use after bisect, or whenever runs disagree. Runs repeated trials on the culprit and its parent and turns the counts into a verdict - DETERMINISTIC_PROVEN or FLAKY_BOUNDED (wilson, rule-of-three, or exact-one-sided 95% bound) - computed by code. Never declares a bug fixed.
---

# Flake confidence (FR-06)

## Commands

Run against the target library's checkout inside the sandbox (`/opt/nutshell`):

```bash
bun /opt/nutshell/core/src/cli.ts flake \
  --repo-dir <target checkout> --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" \
  --culprit <culprit_sha from bisect.json> --input minimal_repro.<ext> \
  --baseline baseline_signature.json --runs 10 --flaky-runs 40 --out verdict.json
```

Optional flags:

- `--parent <sha>`: parent commit to test (defaults to `<culprit>^`).
- `--no-checkout`: run the current tree only without checking out `--culprit` or `--parent` (leaves `parent_trials: null`; use for flaky inputs with no bisect).
- `--runs <N>`: initial trials per commit (default `10` `[DESIGN]`).
- `--flaky-runs <N>`: total culprit trials when `0 < exact_failures < runs` (default `40` `[DESIGN]`).
- `--lib-root <dir>` (repeatable), `--timeout <ms>` (default `15000` `[DESIGN]`), `--quiet`.

When `--no-checkout` is omitted, the command checks out `--culprit`, runs `--runs` trials, widens to `--flaky-runs` if culprit failures are intermittent, then checks out `--parent` for `--runs` trials, and restores the original branch in `finally`.

## `verdict.json` schema and wording

`verdict.json` contains `status`, `culprit_trials` (`{ runs, exact_failures } | null`), `parent_trials` (`{ runs, exact_failures } | null`), `interval` (`{ method: "wilson" | "rule-of-three" | "exact-one-sided", level: 0.95, lower, upper } | null`), `fisher_p` (`{ value, sided: "one" | "two" } | null`), and `notes`.

Match what `core/src/brief.ts` (`howSure`) renders:

| `status` / `interval.method` | What `brief` renders |
| --- | --- |
| `DETERMINISTIC_PROVEN` (`k = N >= 10` on culprit, `0/N` on parent) | `**DETERMINISTIC_PROVEN**: fails <k>/<N> at the culprit with the exact signature and passes <parent_passes>/<parent_runs> at its parent. Fisher exact p = <value> (two-sided).` |
| `FLAKY_BOUNDED` + `wilson` | `**FLAKY_BOUNDED**: <k>/<N> exact-signature failures. 95% Wilson interval for the failure rate: <lower%> to <upper%>.` |
| `FLAKY_BOUNDED` + `exact-one-sided` or `rule-of-three` (`k = 0`) | `**FLAKY_BOUNDED**: 0/<N> exact-signature failures. Failure rate at most <upper%> (95% exact one-sided bound).` (or `Rule of Three bound`) |

All numbers in `verdict.json` are `[MEASURED]` once produced by `cli.ts flake`. When citing numbers in any brief or summary, label every number per `docs/epistemic-labels.md` (`[DESIGN]` for defaults, `[TARGET]` for goals, `[MEASURED]` for observed counts and bounds).

## Hard rules

- Never call a bug "fixed", "resolved" or "gone", or say it no longer occurs, on `k = 0` runs (never use that wording in prose or summaries). Zero failures in `N` runs is an upper bound on the failure rate, computed via `exact-one-sided` (`1 - 0.05^(1/N)`) or `rule-of-three` (`3/N`).
- Always name the bound method (`wilson`, `rule-of-three`, or `exact-one-sided`) and for `fisher_p` always state `sided` (`one-sided` or `two-sided`).
- Copy numbers from `verdict.json` verbatim. Never round them differently, invent numbers, or compute your own bounds.
- Only exact-signature failures (`signature_sha256` and `normalizer_version` match) count toward `exact_failures`.

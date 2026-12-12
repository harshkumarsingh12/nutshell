---
name: slippage-guarded-shrink
description: Use to shrink a huge crashing input to a minimal reproducer that still fails with the exact baseline signature. You propose at most 8 semantic cuts, code verifies each one, then deterministic ddmin finishes. Rejects any candidate that fails differently (slippage).
---

# Slippage-guarded shrink (FR-03, FR-04)

You are the Reducer. Your ideas are candidates; code decides which ones survive.

## Phase 1: semantic candidates (you)

Follow [`agent/reducer-prompt.md`](../../agent/reducer-prompt.md). Look at the `20`-line `[DESIGN]` payload preview
and the signature's `top_frames`. Propose cuts that are likely to keep the failure, for example "keep only the record
that reaches `parse_block`". Write each candidate to a file and verify it against the sandbox CLI (or `core/src/cli.ts`
from the repo root on the non-isolated local runner):

```bash
bun /opt/nutshell/core/src/cli.ts reduce --verify <candidate file> \
  --repo-dir <target checkout> --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" \
  --baseline baseline_signature.json --workdir .nutshell
```

The command prints JSON with `outcome` (`keeps-signature`, `slippage`, or `passes`), `lines`, `observed`, and
`candidates_used`, and appends to `<workdir>/llm-ledger.jsonl`. Keep the smallest `keeps-signature` candidate. Exit `5`
`[DESIGN]` means code refused the candidate because the LLM budget is spent (`8` `[DESIGN]` candidates or `2` `[DESIGN]`
consecutive misses): go directly to Phase 2.

## Phase 2: ddmin (code)

```bash
bun /opt/nutshell/core/src/cli.ts reduce --ddmin <best candidate or original payload> \
  --repo-dir <target checkout> --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" \
  --baseline baseline_signature.json --original <original payload> \
  --out minimal_repro.<ext> --report reduction.json --workdir .nutshell
```

Optional flags:

- `--original <file>`: original unreduced payload path (defaults to the `--ddmin` path; pass it whenever Phase 1 produced
  a smaller starting file so `input_lines_before` records the original line count).
- `--report <file>`: reduction report path (default `reduction.json`).
- `--max-runs <N>`: ddmin execution budget (default `3000` `[DESIGN]`).
- `--workdir <dir>`: working directory for `llm-ledger.jsonl` and temporary candidate files (default `.nutshell`). Pass
  the same `--workdir` in Phase 1 and Phase 2 so `reduction.json` counts the Phase 1 LLM candidates.
- `--lib-root <dir>` (repeatable), `--timeout <ms>` (default `15000` `[DESIGN]`), `--quiet`.

## `reduction.json` schema

`reduction.json` contains `input_lines_before`, `input_lines_after`, `llm_candidates_tested` (`0`..`8` `[DESIGN]`),
`candidates_tested`, `rejected_for_slippage`, `minimality` (`locally-1-minimal` | `budget-exhausted`),
`baseline_signature_sha256`, `reproducer_path`, and `reproducer_sha256`. All counts in `reduction.json` are `[MEASURED]`
once produced by `cli.ts reduce`.

## Hard rules

- Stop Phase 1 after **`8` `[DESIGN]` candidates** or **`2` `[DESIGN]` consecutive misses**, whichever comes first, then
  run ddmin. Code enforces this with exit `5` `[DESIGN]`.
- Never accept a non-zero exit without a matching `signature_sha256` and `normalizer_version`. A different exception,
  message, frame set, or timeout (when baseline was not a timeout) is slippage, even if it looks related.
- If no Phase 1 candidate kept the signature, run ddmin on the original payload.
- Report `minimality` from `reduction.json` verbatim: `locally-1-minimal` never becomes "globally minimal" or "smallest
  possible", and `budget-exhausted` must be reported as written.
- Return only the JSON object contract required by `agent/instructions.md` (`reproducer_path`, `reproducer_sha256`,
  `input_lines_before`, `input_lines_after`, `llm_candidates_tested`, `candidates_tested`, `rejected_for_slippage`,
  `minimality`), copied verbatim from `reduction.json` with no prose.

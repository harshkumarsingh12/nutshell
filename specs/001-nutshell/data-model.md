# 001 Nutshell: data model

The source of truth is the zod schemas in [`core/src/schemas.ts`](../../core/src/schemas.ts). The JSON Schemas in
[`contracts/`](contracts/) are generated from them (`bun run contracts`); a test fails if the two drift.

Every artifact is a JSON file in the sandbox working directory. Artifacts flow forward only: each step reads earlier
artifacts and writes its own.

| Artifact | Written by | Read by | Schema |
|---|---|---|---|
| `intake.json` | step 1 (agent) | 2, 5, 6 | `Intake` |
| `baseline_signature.json` | `core signature` | 3, 4, 5 | `FailureSignature` |
| `reduction.json` | `core reduce` | 5, 6 | `Reduction` |
| `bisect.json` | `core bisect` | 4, 5 | `Bisect` |
| `verdict.json` | `core flake` | 5 | `Verdict` |
| `brief.md` | `core brief` | 6 | markdown |
| guard input / output | agent ↔ `guard` | | `GuardPostInput`, `GuardPostOutput` |

## FailureSignature

| Field | Type | Notes |
|---|---|---|
| `kind` | `exception` \| `timeout` \| `signal` \| `exit_code` \| `none` | `none` = exit 0 |
| `exception_type` | string \| null | e.g. `KeyError` |
| `normalized_message` | string | hex addresses, absolute paths, timestamps, temp names and all integers replaced by placeholders |
| `top_frames` | string[] (≤ 3) | `module:function` of the innermost library frames, no line numbers |
| `exit_code` | int \| null | null on timeout or signal |
| `signature_sha256` | 64-hex | sha256 over the canonical JSON of the four fields above |
| `normalizer_version` | string | bump when normalization changes; hashes from different versions never compare |

Equality rule (FR-03): two runs fail "the same way" iff their `signature_sha256` match **and** `normalizer_version`
matches.

## Reduction

`input_lines_before`, `input_lines_after`, `llm_candidates_tested` (0..8), `candidates_tested`,
`rejected_for_slippage`, `minimality` (`locally-1-minimal` | `budget-exhausted`), `baseline_signature_sha256`,
`reproducer_path`, `reproducer_sha256`.

## Bisect

`repo`, `good_sha`, `bad_sha`, `culprit_sha` (null unless `FOUND`), `status` (`FOUND` | `INCONCLUSIVE_SKIPPED` |
`NOT_BISECTED`), `candidate_shas[]` (the commits git could not tell apart, from "The first bad commit could be any
of:"; empty unless `INCONCLUSIVE_SKIPPED`), `steps[]` (`sha`, `outcome` good/bad/skip, `reason`,
`signature_sha256`), `counts` (good, bad, skip).

## Verdict

`status` (terminal state), `culprit_trials` and `parent_trials` (`runs`, `exact_failures`), `interval` (`method`
wilson | rule-of-three | exact-one-sided, `level` 0.95, `lower`, `upper`), `fisher_p` (`value`, `sided`
one | two), `notes`.

## Guard

Input: `repo`, `issue_number`, `bound_head_sha`, `reproducer_sha256`, `body_markdown`, `labels[]`.

Output, success: `ok: true`, `comment_url`, `labels_applied[]`, `head_sha`.
Output, refusal: `ok: false`, `error` (`REPO_NOT_ALLOWED` | `ISSUE_CLOSED` | `STALE_APPROVAL_REJECTED` |
`HASH_MISMATCH` | `GITHUB_ERROR`), `detail`, optional `live_head_sha`, optional `fallback_path`.

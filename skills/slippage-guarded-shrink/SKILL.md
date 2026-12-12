---
name: slippage-guarded-shrink
description: Use to shrink a huge crashing input to a minimal reproducer that still fails with the exact baseline signature. You propose at most 8 semantic cuts, code verifies each one, then deterministic ddmin finishes. Rejects any candidate that fails differently (slippage).
---

# Slippage-guarded shrink (FR-03, FR-04)

You are the Reducer. Your ideas are candidates; code decides which ones survive.

## Phase 1: semantic candidates (you)

Look at the 20-line payload preview and the signature's `top_frames`. Propose cuts that are likely to keep the
failure, for example "keep only the record that reaches `parse_block`". Write each candidate to a file and verify it:

```bash
bun /opt/nutshell/core/src/cli.ts reduce --verify <candidate file> \
  --repo-dir <target checkout> --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" \
  --baseline baseline_signature.json
```

The command prints `keeps-signature`, `slippage` or `passes`. Keep the smallest `keeps-signature` candidate. Exit 5
means code refused the candidate because the budget is spent: go to phase 2.

## Phase 2: ddmin (code)

```bash
bun /opt/nutshell/core/src/cli.ts reduce --ddmin <best candidate or original payload> \
  --repo-dir <target checkout> --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" \
  --baseline baseline_signature.json --original <original payload> \
  --out minimal_repro.<ext> --report reduction.json
```

## Hard rules

- Stop phase 1 after **8 candidates** or **2 consecutive misses**, whichever comes first, then run ddmin. Code enforces this too.
- Never accept a non-zero exit without a matching `signature_sha256`. A different exception is slippage, even if it
  looks related.
- If no candidate kept the signature, run ddmin on the original payload.
- Report `minimality` from `reduction.json` as written: "locally 1-minimal" never becomes "minimal" or "smallest
  possible".
- Return exactly the JSON contract the root agent asked for. Every number comes from `reduction.json`.

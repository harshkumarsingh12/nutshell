# ADR 0003: Approval binding enforced in guard

- Status: Accepted
- Date: 2026-12-12
- Spec: FR-08, FR-09, FR-10

## Context

The original spec imagined a custom approval card with a `REQUEST_REVERIFY` button. TrueForge's native tool approval is
Allow/Deny with the tool arguments shown (`require_approval_for_tools` on an MCP server, verified against v0.189.0 docs
and `docs/openapi.json`). A human clicks Allow on arguments that were true when the brief was computed; the world can
change before the call runs.

## Decision

- Approval is requested natively, by tool name: `require_approval_for_tools: ["post_verified_report"]` on the `guard`
  server.
- The binding lives in tool code. `post_verified_report` takes `bound_head_sha` and `reproducer_sha256` as arguments
  (so the human sees them) and, at execution time, re-checks in order: allow-list → issue open → live HEAD equals bound
  HEAD → reproducer hash present in the body → post → labels → URL. Any mismatch returns a structured error and writes
  nothing.
- No `REQUEST_REVERIFY` button. On `STALE_APPROVAL_REJECTED` the agent itself re-runs steps 2-5 against the new HEAD and
  asks for a fresh approval.
- guard runs outside the sandbox and is the only holder of the GitHub write token.

## Consequences

- A human click cannot override a failed check (I3).
- guard is the security-critical component and gets unit tests with a mocked GitHub (#14).
- Comment + labels are not atomic in GitHub's API. guard deletes the comment if labelling fails.

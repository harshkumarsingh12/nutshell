# Agent Card source (1 page, #27)

Fill from the deck; the PDF must match the deck word for word.

- **Name**: Nutshell
- **One-liner**: A TrueForge agent that shrinks a huge crashing input to a minimal reproducer with the *same* failure,
  bisects to the culprit commit, bounds flakiness honestly, and posts to the issue only after a human approves, with
  the approval voided if the repo moved.
- **Inputs**: GitHub issue on an allow-listed fork, with a payload link.
- **Outputs**: minimal reproducer, culprit commit, verdict with bound, 4-block Maintainer Brief, issue comment + labels.
- **Tools**: GitHub MCP (read-only), guard MCP (`post_verified_report` with approval, `get_live_head`), sandbox CLI
  `@nutshell/core`.
- **Capabilities**: Tool Approval, Sandboxed Code Execution, Context Engineering, MCP Tools and Skills, Sub-Agents.
- **Model**: _fill at Gate 1_ (free/open).
- **Guardrails**: I1-I5 (constitution), allow-list, stale-HEAD rejection, 15 s timeout, egress allow-list.
- **Terminal states**: DETERMINISTIC_PROVEN, FLAKY_BOUNDED, CANNOT_REPRODUCE, STALE_APPROVAL_REJECTED, ENV_SETUP_BLOCKED.
- **Results**: _fill from `benchmark/results_log.json`, labelled_.
- **Not**: a patcher. No PRs.

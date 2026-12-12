# Agent Card source (1 page, #30)

Fill from the deck; the PDF must match the deck word for word.

- **Name**: Nutshell
- **One-liner**: A TrueForge agent that shrinks a huge crashing input to a minimal reproducer with the *same* failure,
  bisects to the culprit commit, bounds flakiness honestly, and posts to the issue only after a human approves, with
  the approval voided if the repo moved.
- **Inputs**: GitHub issue on an allow-listed fork, with a payload link.
- **Outputs**: minimal reproducer, culprit commit, verdict with bound, 4-block Maintainer Brief, issue comment + labels.
- **Tools**: GitHub MCP (read-only), guard MCP (`post_verified_report` with approval, `get_live_head`), non-isolated local runner
  `@nutshell/core`.
- **Planned capabilities** [DESIGN]: Tool Approval, Sandboxed Code Execution, Context Engineering, MCP Tools and Skills, Sub-Agents.
- **Model**: Groq `openai/gpt-oss-20b` [MEASURED] via direct tool call only. See [Gate 1](../gate-1.md).
- **Guardrails**: I1-I5 (constitution), allow-list, stale-HEAD rejection, 15 s timeout [DESIGN]. No isolation or egress guarantee.
- **Terminal states**: DETERMINISTIC_PROVEN, FLAKY_BOUNDED, CANNOT_REPRODUCE, STALE_APPROVAL_REJECTED, ENV_SETUP_BLOCKED.
- **Results**: _fill from `benchmark/results_log.json`, labelled_.
- **Not**: a patcher. No PRs.

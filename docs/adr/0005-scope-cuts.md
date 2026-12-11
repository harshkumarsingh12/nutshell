# ADR 0005: Scope cuts for a one-day prototype

- Status: Accepted
- Date: 2026-12-12

## Decision

Cut, and keep out of README and deck claims:

| Cut | Why |
|---|---|
| TrueForge Memory | Needs a Zep key and adds nothing to proof. We claim **5** capabilities, not 6; the rubric needs ≥ 4 with Tool Approval. |
| Custom React frontend / `@truefoundry/trueforge-ui` embedding | The built-in TrueForge chat UI is enough. Embedding is a Round 2 idea. |
| TypeScript orchestrator files | Agents are TrueForge config (ADR 0004). |
| `REQUEST_REVERIFY` approval button | Native approval is Allow/Deny; re-verification is agent-driven (ADR 0003). |
| Hour-by-hour sprint table | Replaced by gates and milestones. |
| Public rubric self-audit scorecard | Checklists stay private in `docs/submission/`. |
| Patch generation, PRs | Scope honesty (I4). |

Demoted:

- Held-out bug #4 is a stretch issue (P2), not a blocker.
- Drill 4 (runaway) and Drill 5 (outage) exist as small defaults (15 s timeout, local fallback brief) but are not demo
  or slide material. Demo drills: slippage, stale approval, flaky.

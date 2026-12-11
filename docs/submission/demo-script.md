# Demo script (≤ 3:00, #31)

Harsh drives and records; Sikruti writes the final script and edits. Times are targets.

| Time | Shot | Proves |
|---|---|---|
| 0:00-0:15 | The issue on our fork: 3k-line payload, crash. "Maintainers skip these." | Problem |
| 0:15-1:00 | Live: intake (20-line preview only), baseline signature, Reducer sub-agent, a slippage candidate **rejected**, ddmin to N lines | Context engineering, sub-agents, slippage drill |
| 1:00-1:30 | Forensics sub-agent: tri-state bisect with skips counted, culprit SHA, 10/10 vs 10/10 | Sandbox, proof |
| 1:30-2:00 | Brief → approval card → Allow → real comment on the fork | Tool approval |
| 2:00-2:25 | Push a dummy commit while approval is pending → `STALE_APPROVAL_REJECTED` → agent re-verifies → fresh approval | Stale-approval drill + recovery |
| 2:25-2:45 | Flaky bug: 6/40 with the Wilson interval; 0/30 shows the upper bound, never "fixed" | Flake drill |
| 2:45-3:00 | Baseline comparison (ties shown), close | Honesty |

Speed up long waits on screen and say so in a caption. Label SYNTHETIC fixtures on screen.

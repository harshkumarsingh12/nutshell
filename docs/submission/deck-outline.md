# Deck outline (≤ 10 slides, #29)

Use the official template. Every number carries a label. Mandatory slides are marked ★.

1. **Title**: Nutshell, "Put the bug in a nutshell, then prove it." Team.
2. **Problem**: a bug report with a 3,000-line crashing input. Maintainers skip it. Naive shrinkers and bisects lie
   (slippage, wrong culprit, "fixed" after 0 failures).
3. ★ **Workflow**: the 7 steps (from `specs/001-nutshell/plan.md`).
4. ★ **Architecture**: layers and trust boundaries; guard is the only token holder.
5. ★ **TrueForge capability map**: the 5 capabilities and where each shows up.
6. **Proof, not vibes**: FailureSignature + tri-state bisect + flake bounds. The invariants I1-I5.
7. ★ **Failure drills**: slippage rejected, stale approval rejected and recovered, flaky bounded.
8. **Results vs plain-script baseline**: table from `benchmark/results_log.json`, ties shown.
9. ★ **Feasibility and cost**: free models, Daytona sandbox minutes, per-bug runtime `[MEASURED]`.
10. **Limits and next**: forensics only, locally 1-minimal, what Round 2 adds.

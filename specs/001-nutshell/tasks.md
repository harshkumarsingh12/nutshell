# 001 Nutshell: tasks

Mirrors the GitHub issues one to one. Issue numbers are offset by 3 because Dependabot opened PRs #1-#3 first. Times are IST on 12 Dec 2026.
Deadline 23:59 · CODE_FREEZE 17:59 · UPLOAD_BY 20:59.

| Task | Issue | Milestone | Title | Owner | Reviewer | Priority | Spec |
|---|---|---|---|---|---|---|---|
| 1 | #4 | M0 | Enable Issues on forks, fork-only fine-grained PAT, local `.env` | Harsh | Sristee | P0 | FR-11, NFR-02 |
| 2 | #5 | M0 | GATE 1: TrueForge + model tool call + Daytona + GitHub MCP + local guard MCP | Harsh | Sristee | P0 | gate |
| 3 | #6 | M0 | Select and pin 3 real bugs + 3 reserves | Sikruti | Sumedha | P0 | FR-11 |
| 4 | #7 | M0 | Fork the 3 repos, payload fixtures branch, one issue per bug | Sikruti | Sumedha | P0 | FR-01, FR-11 |
| 5 | #8 | M1 | FailureSignature normalizer + SHA-256 matcher | Sumedha | Sikruti | P0 | FR-02, FR-03 |
| 6 | #9 | M1 | Candidate verifier + ddmin with signature guard | Sumedha | Sikruti | P0 | FR-03, FR-04, NFR-01 |
| 7 | #10 | M1 | Tri-state git bisect runner + audit counts | Sristee | Harsh | P0 | FR-05 |
| 8 | #11 | M1 | Flake statistics: Wilson, Rule of Three, exact one-sided, verdict mapping | Sikruti | Sumedha | P0 | FR-06 |
| 9 | #12 | M1 | Sandbox runner: 15 s timeout, 512 MB cap, process-group kill | Sristee | Harsh | P1 | NFR-01 |
| 10 | #13 | M1 | SKILL.md: failure-signature, slippage-guarded-shrink | Sumedha | Sikruti | P1 | FR-02..04 |
| 11 | #14 | M1 | SKILL.md: flake-confidence | Sikruti | Sumedha | P1 | FR-06 |
| 12 | #15 | M1 | Semantic reduction prompt + free-model comparison | Sumedha | Sikruti | P1 | FR-04, NFR-05 |
| 13 | #16 | M1 | Maintainer Brief renderer | Sikruti | Sumedha | P0 | FR-07 |
| 14 | #17 | M1 | guard MCP: checks, atomic post, fallback | Sristee | Harsh | P0 | FR-08, FR-09, FR-10 |
| 15 | #18 | M2 | `scripts/bootstrap-trueforge.ts` | Harsh | Sristee | P0 | NFR-03 |
| 16 | #19 | M2 | Agent instructions + manifest, approval by tool name | Harsh | Sristee | P0 | FR-04, FR-08 |
| 17 | #20 | M2 | GATE 2: end-to-end on bug #1 | Harsh | Sristee | P0 | gate |
| 18 | #21 | M2 | Stale-HEAD drill | Harsh | Sristee | P0 | FR-09 |
| 19 | #22 | M2 | Slippage-trap run (bug #2) and flaky run (bug #3) | Sikruti | Sumedha | P0 | FR-03, FR-06 |
| 20 | #23 | M3 | `plain-ddmin-bisect.ts` baseline | Sumedha | Sikruti | P0 | FR-12 |
| 21 | #24 | M3 | `run-benchmark.ts` + `results_log.json` | Sikruti | Sumedha | P0 | FR-12, NFR-04 |
| 22 | #25 | M3 | Security pass | Sristee | Harsh | P0 | NFR-02 |
| 23 | #26 | M3 | README final | Harsh | Sristee | P0 | NFR-04 |
| 24 | #27 | M3 | CODE FREEZE: tag, pin, fresh-clone test | Harsh | Sristee | P0 | gate, NFR-03 |
| 25 | #28 | M3 | STRETCH: held-out unseen bug | Sumedha | Sikruti | P2 | stretch |
| 26 | #29 | M4 | 10-slide deck PDF | Sikruti | Sumedha | P0 | NFR-04 |
| 27 | #30 | M4 | 1-page Agent Card PDF | Sikruti | Sumedha | P0 | NFR-04 |
| 28 | #31 | M4 | Demo video ≤ 3:00 | Harsh + Sikruti | Sumedha | P0 | |
| 29 | #32 | M4 | GATE 3: Unstop upload | Harsh | Sristee | P0 | gate |

## Milestones

| Milestone | Due (IST) |
|---|---|---|
| M0 Setup and Gate 1 | 04:00 |
| M1 Core engine | 10:00 |
| M2 Integration and Gate 2 | 13:59 |
| M3 Benchmark, polish, freeze | 17:59 |
| M4 Submission pack and upload | 20:59 |

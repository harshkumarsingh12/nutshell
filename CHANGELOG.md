# Changelog

All notable changes are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.0-prototype] - 2026-12-12

Code Relay 5.0 Round 1 submission.

### Added

- Proof engine and CLI: intake, FailureSignature, slippage-guarded ddmin with an LLM candidate budget, tri-state
  bisect, flake verdicts (Wilson, Rule of Three, exact one-sided, Fisher exact), 4-block Maintainer Brief.
- guard MCP server: allow-list, issue-open, stale-HEAD and reproducer-hash checks, atomic post, fallback brief.
- Bug corpus (tomlkit #571, Python-Markdown #1712, SYNTHETIC flaky fixture, 3 reserves) with forks and issues.
- Exit-code-only baseline, benchmark runner and the first [MEASURED] results log.
- Read-only TrueForge intake bootstrap (`scripts/bootstrap-trueforge.ts`) and an offline full-agent manifest preview.
- Gate 1 record, M3 security pass, threat model, ADRs.

### Known gaps

- The full agent has not run end to end through TrueForge: TrueForge blocks registering the localhost guard URL.
- Non-isolated local runner; Daytona isolation is [DESIGN].

## Scaffold - 2026-12-12

### Added

- Repository scaffold: constitution, feature spec (FR-01..12, NFR-01..07), plan, data model and JSON Schema contracts.
- `@nutshell/core` CLI and module stubs with an acceptance-criteria test ledger (`test.todo`).
- `guard` MCP server skeleton (streamable HTTP on Bun) with `post_verified_report` and `get_live_head`.
- TrueForge agent manifest, instructions and three skills.
- Guardrails: commit-msg hook and CI against AI co-author trailers, gitleaks secret scan, CI on Bun.

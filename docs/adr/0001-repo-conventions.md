# ADR 0001: Repository conventions

- Status: Accepted
- Date: 2026-12-12
- Deciders: Harsh

## Context

The team has shipped two earlier repos together: `proof-of-intent` (TypeScript monorepo, PayPal hackathon) and
`dead-reckoning` (Python + Android, SIH 2026). Both were studied read-only before scaffolding Nutshell, so that
contributors meet familiar conventions on a one-day clock.

## What the reference repos do

| Area | proof-of-intent | dead-reckoning |
|---|---|---|
| README order | title + one-liner, How it works, Try it, Repository map, Documentation, What this is not, Team, License | problem, approach, architecture, targets, what makes this hard to break, quickstart, repository map, status, team, references, license |
| Specs | `docs/specs/NNNN-name.md`, one per area, with a TEMPLATE | `docs/BUILD_PLAN.md` |
| Issue templates | GitHub issue forms (`task.yml`, `bug.yml`, `spec.yml`, `config.yml` with contact links) | markdown templates |
| PR template | What and why / Spec / Definition of done / How I tested | similar checklist |
| CODEOWNERS | header table of name, handle and area, then grouped path rules | same style |
| CI | `ci.yml` + `pr-hygiene.yml` (semantic PR title, pinned gitleaks binary verified by SHA-256) | per-stack CI + `pr-hygiene.yml` |
| Unbuilt acceptance criteria | `ledger()` wrapper over `test.fails` with typed owners | `xfail(strict=True)` with owner in the reason |
| Labels | `area:*`, `type:*`, `P0..P2`, `blocked`, `stretch` | similar |
| License | Apache-2.0 | MIT |
| Commits | Conventional Commits, lowercase subject, squash-merged with PR number | same |
| Branch protection | PR required, required checks, admin bypass allowed | PR + 1 approval, admins enforced |

## Decision

Mirror these:

- README section order from proof-of-intent (it is the closest match: a TypeScript monorepo with a judge audience).
- Issue forms in YAML with a `config.yml` that links the spec, and a PR template with *What and why / Spec / Definition of done / How I tested*.
- CODEOWNERS header table followed by grouped path rules.
- A semantic PR title check plus a gitleaks binary pinned by version and SHA-256, not the gitleaks action (the action's
  release download caused flaky failures in proof-of-intent, #210 there).
- Conventional Commits with lowercase subjects and no trailing period. Squash merges, so the PR title is the commit.

Deliberate deviations, each because the Nutshell bootstrap brief is explicit:

- **Specs live in `specs/`** (spec-kit layout: `constitution.md` + `001-nutshell/`), not `docs/specs/`. The stable IDs
  (FR-01..12, NFR-01..07) are referenced from issues, tests and PRs, so one feature folder is enough.
- **Unbuilt acceptance criteria are `test.todo(...)`**, not `test.fails`. Day-0 CI must be green with no
  behaviour, and Bun prints todos in its summary. When work lands, the todo becomes a real `test(...)`. The cost is that
  a todo cannot flip CI red the way a strict xfail can; reviewers check the PR's FR ID against the todo it removes.
- **Labels use `priority:P0` and `track:*`** instead of `P0` and `area:*` (the brief defines the label set).
- **MIT license**, held by the four team members.
- **Branch protection requires a PR and green CI but no approval, with admin bypass allowed**: see `CONTRIBUTING.md`.
- **Bun only** for our code (package manager, runtime, test runner). See NFR-07.

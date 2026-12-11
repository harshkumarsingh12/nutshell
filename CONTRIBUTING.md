# Contributing to Nutshell

One-day hackathon, four people, one spec. This page is short on purpose.

## Setup

First time on this machine? Follow [docs/SETUP.md](docs/SETUP.md) (macOS and Windows), then:

```bash
bun scripts/setup.ts      # enables .githooks (commit-msg check) and runs bun install --frozen-lockfile
cp .env.example .env
```

**Bun only** for our code: `bun install`, `bun run`, `bun test`, `bunx`. No npm, npx, yarn or pnpm, and no Python or
shell scripts for our code. Python is only the runtime of the buggy libraries we test; TrueForge is launched with
`bunx` (see README).

## Flow: spec first

1. Pick your issue. It names the spec IDs (FR-xx / NFR-xx), the owner and the reviewer.
2. If the behaviour you need differs from [`specs/001-nutshell/spec.md`](specs/001-nutshell/spec.md), change the spec
   first (open a "Spec change" issue, or put the spec edit in the same PR and say so).
3. Branch: `feat/FR-05-tri-state-bisect`, `fix/FR-08-label-rollback`, `docs/readme-results`, `chore/...`.
4. Turn the `test.todo("FR-xx: ...")` lines you implement into real `test(...)` cases. Never delete a todo without
   replacing it with a test.
5. If you change `core/src/schemas.ts`, run `bun run contracts` and commit the regenerated `specs/001-nutshell/contracts/`.
6. `bun run lint && bun run typecheck && bun test` before you push.
7. Open a PR that links its issue (`Closes #n`) and names the spec ID. Your reviewer (named in the issue) reviews it.

## Commits

[Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `docs:`, `test:`, `chore:`, `ci:`,
`refactor:`, optionally scoped (`feat(core): ...`). Lowercase subject, no trailing period. PRs are squash-merged, so the
PR title becomes the commit and must follow the same format.

**No AI co-author trailers and no "generated with" lines** in commits, PR bodies, issues, README or comments. Commit
under your own git identity. The `commit-msg` hook rejects them locally and the `no-ai-coauthor` workflow rejects them
in CI.

## Numbers

Every number that leaves the repo carries `[DESIGN]`, `[TARGET]` or `[MEASURED]`
([docs/epistemic-labels.md](docs/epistemic-labels.md)). `[MEASURED]` cites a log entry or a command.

## Secrets

Never commit `.env`, tokens or keys. Run `bun scripts/check-secrets.ts` before pushing; CI runs gitleaks.

## Branch protection on `main`

`main` requires a pull request and passing CI. It does **not** require an approving review, and admins can bypass.
Why: on deadline day a stuck approval must not block a green, reviewed-in-spirit fix. Cross-review is still expected
for every PR (the reviewer is named in each issue); the rule is social, not mechanical, until the code freeze.

## Ownership

See [`.github/CODEOWNERS`](.github/CODEOWNERS). Stay in your area or ask its owner.

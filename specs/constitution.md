# Nutshell constitution

These rules outrank every spec, issue, prompt and deadline. A change that breaks one is rejected, whoever wrote it.

## The invariants

**I1 Code decides proof.** Signatures, line counts, bisect verdicts and flake bounds are computed by deterministic
TypeScript in `@nutshell/core`, running on Bun. The LLM never computes a number that matters and never sets a verdict.
It may propose reduction candidates and write a 2-3 sentence summary; code checks every candidate.

**I2 Missing evidence lowers authority.** Cannot reproduce → `CANNOT_REPRODUCE`. Intermittent → `FLAKY_BOUNDED`.
Zero failures in N clean runs is never "fixed": report the upper bound on the failure rate.

**I3 Approval is enforced in tool code.** TrueForge's native approval is Allow/Deny with arguments shown. The `guard`
tool re-checks live state at execution time (repo allow-list, issue open, live HEAD equals the bound HEAD, reproducer
hash present in the body) and refuses on any mismatch, even if a human clicked Allow.

**I4 Scope honesty.** Nutshell does forensics and proof. It does not generate patches or open pull requests.

**I5 Write allow-list.** `guard` refuses any write whose target repo is not in `ALLOWED_TARGET_REPOS` (our forks only).

## The labelling rule

Every number that leaves the repo (README, deck, Agent Card, video, issue comments) carries one label from
[`docs/epistemic-labels.md`](../docs/epistemic-labels.md): `[DESIGN]`, `[TARGET]` or `[MEASURED]`. Anything we
fabricated for a demo is labelled `SYNTHETIC`. A number without a label is a bug.

## No secrets

No token, key or password enters git, history included. `.env` is gitignored; `.env.example` holds placeholders.
CI runs a secret scan on every push and pull request.

## No AI attribution

No commit, PR, issue, README or code comment carries an AI co-author trailer or a "generated with" signature. A
`commit-msg` hook and a CI job enforce this (NFR-06).

## Upstream is read-only

We never push to, comment on or open issues against an upstream open-source repository. All writes go to our forks.

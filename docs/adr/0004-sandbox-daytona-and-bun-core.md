# ADR 0004: Sandbox via Daytona, proof engine as the Bun package `@nutshell/core`

- Status: Accepted. [Gate 1](../gate-1.md) selected the non-isolated local runner.
- Date: 2026-12-12
- Spec: FR-02..07, NFR-01, NFR-03, NFR-07

## Context

The original spec was ambiguous between a hand-built sandbox MCP and TrueForge's sandbox, and planned TypeScript
orchestrator files. TrueForge agents are configuration, and Daytona is the only sandbox provider it supports today.
Skills require the sandbox and are git-backed.

## Sandbox design [DESIGN]

- Use a TrueForge sandbox environment on Daytona, `nutshell-env`. Its build script installs a pinned Bun, clones this
  repo at a pinned commit SHA and runs `bun install --frozen-lockfile`. Python comes from the image (target runtime
  only).
- All deterministic logic lives in `@nutshell/core`, invoked as `bun core/src/cli.ts <signature|reduce|bisect|flake|brief>`.
  Skills tell the agent which commands to run; they contain no logic of their own.
- Egress uses the environment's domain allow-list. The runtime list starts at `github.com, codeload.github.com, pypi.org,
  files.pythonhosted.org`. Gate 1 records which extra hosts the *build* needs (bun.sh installer, GitHub release assets,
  npm registry); those stay out of the runtime list where the platform allows it.
- Claim only what Gate 1 proves (see `plan.md`, Isolation claim).

## Fallback (decided in advance, applied at Gate 1 if needed)

If Daytona or the local guard MCP connection does not work by Gate 1, run `bun core/src/cli.ts` locally against a temp
checkout with the target library's own venv. Label it "non-isolated local runner" everywhere and drop isolation claims.

## Consequences

- Sandbox reproduction remains unverified. The planned build uses the sandbox configuration from `scripts/bootstrap-trueforge.ts` and a pinned SHA.
- The sandbox build depends on outbound access to Bun's installer and the npm registry at build time.

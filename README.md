# Nutshell

**Put the bug in a nutshell, then prove it.**

Nutshell is a [TrueForge](https://github.com/truefoundry/trueforge) agent. It takes a real bug report with a huge
crashing input, shrinks it to a minimal reproducer that provably triggers the *same* failure, bisects history to the
culprit commit, separates deterministic from flaky failures with a stated confidence bound, and posts the result to the
issue only after a human approves. The approval is voided if the repo moved in the meantime.

Built for Code Relay 5.0 (IIT Bhubaneswar x TrueFoundry), Web2 track "Agentic AI & Automation", Prototype tier.

> **Status: scaffold.** The architecture, specs, contracts and tests are in place; the engine is being built through
> the [issues](https://github.com/harshkumarsingh12/nutshell/issues). Nothing below is measured yet.

## How it works

1. **Intake**: read the issue and the fork's HEAD through the GitHub MCP. The payload goes into a file; only
   metadata and a 20-line preview enter the model's context.
2. **Baseline**: run the payload at HEAD and compute a **FailureSignature** (exception type, normalized message, top-3
   library frames, sha256). This is the definition of "the same bug".
3. **Reduce**: a Reducer sub-agent proposes at most 8 semantic cuts; code verifies each one against the signature and
   rejects **slippage** (a candidate that fails differently). Deterministic ddmin finishes to a locally 1-minimal repro.
4. **Bisect + trials**: a Forensics sub-agent runs a **tri-state** bisect (bad = exact signature, good = exit 0,
   anything else = skip), then repeated trials on the culprit and its parent.
5. **Brief**: code renders a 4-block Maintainer Brief from the JSON artifacts. The model writes only a 2-3 sentence
   summary.
6. **Approval**: TrueForge asks a human to Allow or Deny `guard.post_verified_report`. After Allow, `guard` re-checks
   live state (repo allow-list, issue open, HEAD unchanged, reproducer hash present) and refuses on any mismatch.
7. **Result**: comment URL and audit trail.

Terminal states: `DETERMINISTIC_PROVEN`, `FLAKY_BOUNDED`, `CANNOT_REPRODUCE`, `STALE_APPROVAL_REJECTED`,
`ENV_SETUP_BLOCKED`.

```mermaid
flowchart LR
    I[Intake] --> B[Baseline signature] --> R[Reduce: LLM ≤ 8 + ddmin] --> F[Tri-state bisect + trials] --> M[Brief] --> A{Human approval} --> G[guard re-validates] --> P[Comment + labels]
    G -- HEAD moved --> B
```

Full diagrams and the TrueForge capability map: [`specs/001-nutshell/plan.md`](specs/001-nutshell/plan.md).

### The invariants

| | |
|---|---|
| **I1** Code decides proof | Signatures, line counts, verdicts and bounds come from deterministic TypeScript, never from the model. |
| **I2** Missing evidence lowers authority | No stable failure → `CANNOT_REPRODUCE`. Zero failures in N runs is an upper bound, never "fixed". |
| **I3** Approval is enforced in tool code | `guard` re-checks live state after a human clicks Allow. |
| **I4** Scope honesty | Forensics only. No patches, no PRs. |
| **I5** Write allow-list | `guard` writes only to repos in `ALLOWED_TARGET_REPOS` (our forks). |

### Planned TrueForge capabilities [DESIGN]

Tool Approval · Sandboxed Code Execution (Daytona) · Context Engineering · MCP Tools and Skills · Sub-Agents.
Memory is deliberately not used.

## Try it

[Gate 1](docs/gate-1.md) selected the **non-isolated local runner**. Only run reviewed code and inputs.

Teammates: follow the step-by-step [setup guide](docs/SETUP.md) (macOS and Windows).

Requirements: [Bun](https://bun.sh) ≥ 1.2 (repo pins `.bun-version`), Node ≥ 22.14 (only to run TrueForge), Python ≥ 3.10
(only as the runtime of the buggy libraries under test).

```bash
git clone https://github.com/harshkumarsingh12/nutshell && cd nutshell
bun scripts/setup.ts            # installs deps, enables the commit-msg hook
cp .env.example .env            # fill in keys (see comments in the file)

bun run lint && bun run typecheck && bun test
bun core/src/cli.ts --help      # the proof engine CLI

# Integration checks only. TrueForge guard registration is blocked (issue #5).
bunx @truefoundry/trueforge@latest   # TrueForge UI at http://localhost:8790
bun guard/src/server.ts              # guard MCP at http://127.0.0.1:8800/mcp
bun scripts/bootstrap-trueforge.ts --sha <pinned commit>
```

### Toolchain: Bun only, with two honest exceptions

Everything we write runs on Bun: package manager, runtime, test runner, scripts. Exceptions:
(a) the buggy open-source libraries under test are pure Python, so Python is needed as the *target* runtime only;
(b) TrueForge is a third-party Node ≥ 22.14 app, launched with `bunx @truefoundry/trueforge@latest`.

## Results

| Metric | Nutshell | Plain ddmin + bisect baseline |
|---|---|---|
| Signature integrity of the final repro | no measurements yet | no measurements yet |
| Candidate executions to minimal repro | no measurements yet | no measurements yet |
| Culprit correct on the slippage-trap bug | no measurements yet | no measurements yet |
| Flake verdict honesty | no measurements yet | no measurements yet |

Every number will carry a label: `[DESIGN]`, `[TARGET]` or `[MEASURED]` ([what they mean](docs/epistemic-labels.md)).
Source of truth: [`benchmark/results_log.json`](benchmark/results_log.json). Ties with the baseline are reported as ties.

## Repository map

| Path | What |
|---|---|
| `specs/` | Constitution and the feature spec (FR-01..12, NFR-01..07), plan, data model, JSON Schema contracts |
| `core/` | `@nutshell/core`: deterministic proof engine and CLI (`signature`, `reduce`, `bisect`, `flake`, `brief`) |
| `guard/` | The only custom MCP server; holds the GitHub token and re-validates before writing |
| `skills/` | Three git-backed `SKILL.md` packs for the agent |
| `agent/` | Root agent instructions and the TrueForge manifest |
| `scripts/` | Setup, TrueForge bootstrap, commit-message and secret checks |
| `benchmark/` | Bug corpus, plain baseline, benchmark runner, `[MEASURED]` log |
| `docs/` | Threat model, ADRs, epistemic labels, submission material |

## Documentation

[Setup](docs/SETUP.md) · [Spec](specs/001-nutshell/spec.md) · [Plan](specs/001-nutshell/plan.md) · [Data model](specs/001-nutshell/data-model.md) ·
[Threat model](docs/threat-model.md) · [ADRs](docs/adr/) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## What this is not

- Not a patcher. Nutshell never writes fixes or opens pull requests.
- Not "globally minimal". Reproducers are locally 1-minimal (removing any single remaining chunk loses the signature).
- Not a fix detector. Zero failures in N runs gives an upper bound on the failure rate, never "fixed".
- Never touches upstream repositories. All writes go to our forks.

## Pre-existing work we build on

| What | Source |
|---|---|
| Agent harness, chat UI, tool approval, sub-agents | [TrueForge](https://github.com/truefoundry/trueforge) |
| GitHub read tools | GitHub MCP server from the TrueForge catalog |
| Runner | Non-isolated local runner. Daytona via TrueForge remains unverified. |
| MCP server SDK | [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk) |
| Delta debugging (ddmin) | Zeller & Hildebrandt, "Simplifying and Isolating Failure-Inducing Input", IEEE TSE 2002 |
| Bisection | `git bisect run` |
| Statistics | Wilson score interval (1927); Rule of Three (Hanley & Lippman-Hand, 1983); Fisher's exact test |

The buggy libraries in the corpus belong to their authors and keep their licenses (`benchmark/bug_corpus.json`).
Any SYNTHETIC fixture is labelled as such here, in the deck and in the video.

## Team

| | GitHub | Area |
|---|---|---|
| Harsh | [@harshkumarsingh12](https://github.com/harshkumarsingh12) | lead; TrueForge setup, agent, CI, demo |
| Sumedha | [@sumedhag28](https://github.com/sumedhag28) | signature, reduction, skills, baseline |
| Sikruti | [@hoursgotviral-dev](https://github.com/hoursgotviral-dev) | corpus, flake stats, brief, benchmark, deck |
| Sristee | [@srshriv](https://github.com/srshriv) | guard, bisect, sandbox hardening, security |

## License

[MIT](LICENSE)

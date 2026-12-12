# Nutshell

**Put the bug in a nutshell, then prove it.**

Nutshell is a bug forensics prototype for [TrueForge](https://github.com/truefoundry/trueforge).
Its local CLI shrinks a crashing input while checking that each accepted reduction preserves the original
failure signature. It can bisect Git history, run repeated trials and render a maintainer brief.

Built for Code Relay 5.0 (IIT Bhubaneswar x TrueFoundry), Web2 track "Agentic AI & Automation", Prototype tier.

## What works today

- **Local tools.** The proof engine, guard MCP server, benchmark runner, exit-code-only baseline and
  [demo fixtures](benchmark/fixtures/) are implemented. Issue intake and the full agent workflow remain unverified.
- **[MEASURED] [Gate 1](docs/gate-1.md).** Groq `openai/gpt-oss-20b` completed a direct `ping`/`pong` tool call.
  Direct MCP discovery listed the guard tools without invoking them. TrueForge blocked registration of the
  localhost guard URL. Tool calling through TrueForge and approved posting remain unverified.
- **Runner.** Gate 1 selected the **non-isolated local runner**. Target code can access host files and the
  network. Use only reviewed code and inputs on a machine without credentials or sensitive data.
  Daytona isolation and egress controls remain [DESIGN].

## Intended agent workflow [DESIGN]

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

### The invariants [DESIGN]

| | |
|---|---|
| **I1** Code decides proof | Signatures, line counts, verdicts and bounds come from deterministic TypeScript, never from the model. |
| **I2** Missing evidence lowers authority | No stable failure → `CANNOT_REPRODUCE`. Zero failures in N runs is an upper bound, never "fixed". |
| **I3** Approval is enforced in tool code | `guard` re-checks live state after a human clicks Allow. |
| **I4** Scope honesty | Forensics only. No patches, no PRs. |
| **I5** Write allow-list | `guard` writes only to repos in `ALLOWED_TARGET_REPOS` (our forks). |

### TrueForge capabilities [DESIGN]

Tool Approval · Sandboxed Code Execution (Daytona) · Context Engineering · MCP Tools and Skills · Sub-Agents.
Memory is deliberately not used. Configured in [`agent/nutshell.agent.json`](agent/nutshell.agent.json); none has run
end to end through TrueForge yet ([Gate 1](docs/gate-1.md)).

## Quick start

[DESIGN] Install Git, [Bun](https://bun.sh) (pinned to `1.4.5` in [`.bun-version`](.bun-version)) and
Python 3.10 or newer for test fixtures (`python` on Windows, `python3` on macOS/Linux).
These checks need no API keys, `.env` file or running services.

```sh
git clone https://github.com/harshkumarsingh12/nutshell
cd nutshell
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun test
bun core/src/cli.ts --help
```

Bun runs the TypeScript tools and tests. For reviewed Python targets, see the
[local reproduction guide](docs/gate-1.md#run-a-trusted-reproduction-locally) for checkout and dependency setup.
For contributor hooks and optional TrueForge setup ([DESIGN] Node.js 22.14 or newer), see [Setup](docs/SETUP.md).

## Results

**Comparison pending.** [`benchmark/results_log.json`](benchmark/results_log.json) contains no runs.
The [benchmark runner](benchmark/run-benchmark.ts) compares Nutshell with
[plain ddmin and bisect](benchmark/plain-ddmin-bisect.ts), which accepts any nonzero exit as failure.
Signature integrity, execution counts, final input size and flake verdicts have no comparative measurements yet.
Report ties and losses alongside wins, with the commit and timestamp for each [MEASURED] run.
See the [evidence labels](docs/epistemic-labels.md).

## Repository map

| Path | What |
|---|---|
| `specs/` | Constitution and the feature spec (FR-01..12, NFR-01..07), plan, data model, JSON Schema contracts |
| `core/` | `@nutshell/core`: deterministic proof engine and CLI (`signature`, `reduce`, `bisect`, `flake`, `brief`) |
| `guard/` | The only custom MCP server; holds the GitHub token and re-validates before writing |
| `skills/` | Three git-backed `SKILL.md` packs for the agent |
| `agent/` | Root agent instructions and the TrueForge manifest |
| `scripts/` | Setup, TrueForge bootstrap, commit-message and secret checks |
| `benchmark/` | Bug corpus, plain baseline, benchmark runner and results log |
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
| Schema validation | [Zod](https://github.com/colinhacks/zod) |
| MCP server SDK | [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk) |
| Delta debugging (ddmin) | Zeller & Hildebrandt, "Simplifying and Isolating Failure-Inducing Input", IEEE TSE 2002 |
| Bisection | `git bisect run` |
| Statistics | Wilson score interval (1927); Rule of Three (Hanley & Lippman-Hand, 1983); Fisher's exact test |

The [corpus](benchmark/bug_corpus.json) records upstream projects, revisions and licenses.
The tomlkit, Python-Markdown and Rich fixtures embed real regression triggers in
[generated demo inputs](benchmark/fixtures/make-payloads.ts).
**SYNTHETIC** applies to [`flaky-synth`](benchmark/fixtures/flaky-synth/), a simulated intermittent failure
independent of Git history. Its revisions are placeholders and culprit bisection does not apply.

## Team

| | GitHub | Area |
|---|---|---|
| Harsh | [@harshkumarsingh12](https://github.com/harshkumarsingh12) | lead; TrueForge setup, agent, CI, demo |
| Sumedha | [@sumedhag28](https://github.com/sumedhag28) | signature, reduction, skills, baseline |
| Sikruti | [@hoursgotviral-dev](https://github.com/hoursgotviral-dev) | corpus, flake stats, brief, benchmark, deck |
| Sristee | [@srshriv](https://github.com/srshriv) | guard, bisect, sandbox hardening, security |

## License

[MIT](LICENSE)

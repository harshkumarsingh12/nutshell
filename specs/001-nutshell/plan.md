# 001 Nutshell: implementation plan

## Shape

There is no TypeScript orchestrator. A TrueForge agent is configuration: instructions, MCP servers, skills and a
sandbox environment, created through TrueForge's HTTP API (`POST /api/v1/agents`). Our code is:

| Piece | What it is | Where it runs |
|---|---|---|
| `agent/` | Root agent instructions + manifest (`CreateAgentRequest`) | TrueForge |
| `scripts/bootstrap-trueforge.ts` | Config as code: model provider, sandbox environment, MCP servers, skills, agent | Your machine, `bun` |
| `@nutshell/core` (`core/`) | Deterministic proof engine and CLI: `signature`, `reduce`, `bisect`, `flake`, `brief` | Daytona sandbox (cloned at a pinned SHA) |
| `skills/` | Three git-backed `SKILL.md` packs that tell the agent which CLI commands to run and the hard rules | Cloned into the sandbox under `/opt/tfy/skills/` |
| `guard/` | The only custom MCP server. Holds the GitHub token; re-validates live state before any write | Outside the sandbox, `bun guard/src/server.ts`, port 8800 |

## Workflow

```mermaid
flowchart TD
    U[Maintainer opens chat in TrueForge UI] --> S1
    S1["1 Intake<br/>GitHub MCP read tools<br/>payload to sandbox file, 20-line preview in context"] --> S2
    S2["2 Clean repro + FailureSignature<br/>sandbox: core signature"] -->|no stable failure| CR([CANNOT_REPRODUCE])
    S2 -->|setup fails x2| EB([ENV_SETUP_BLOCKED])
    S2 --> S3
    S3["3 Reduction<br/>Reducer sub-agent: LLM ≤ 8 candidates, then core reduce (ddmin)<br/>every candidate signature-checked"] --> S4
    S4["4 Bisect + flake trials<br/>Forensics sub-agent: core bisect (tri-state), core flake"] --> S5
    S5["5 Maintainer Brief<br/>core brief renders 4 blocks from JSON<br/>LLM adds 2-3 sentence summary"] --> S6
    S6{"6 Human approval<br/>TrueForge Allow/Deny on guard.post_verified_report"} -->|Deny| END([Stop, nothing posted])
    S6 -->|Allow| G["guard re-validates:<br/>allow-list, issue open, live HEAD, reproducer hash"]
    G -->|HEAD moved| ST([STALE_APPROVAL_REJECTED]) -->|agent re-verifies against new HEAD| S2
    G -->|ok| P["Comment + labels posted atomically"] --> S7
    G -->|GitHub down| FB["out/fallback_brief.md"]
    S7["7 Result URL + audit trace"]
```

## Layers and trust boundaries

```mermaid
flowchart LR
    subgraph Human
      M[Maintainer]
    end
    subgraph TrueForge["TrueForge harness (Node, via bunx)"]
      A[Root agent<br/>free/open model]
      R[Reducer sub-agent]
      F[Forensics sub-agent]
      AP[Native approval<br/>Allow / Deny]
    end
    subgraph Sandbox["Daytona sandbox, egress allow-list"]
      C["@nutshell/core CLI (Bun)"]
      T[Target library venv (Python)]
      SK[skills/*]
    end
    subgraph Guard["guard MCP (Bun, outside sandbox)"]
      GV[validate then write]
      TOK[(GITHUB_TOKEN<br/>fork-only PAT)]
    end
    GH[(GitHub: our forks only)]
    GHM[GitHub MCP<br/>read-only tools]

    M <--> A
    A --> R & F
    R & F --> C --> T
    A --> GHM --> GH
    A --> AP --> GV
    GV --> TOK --> GH
```

The LLM never holds the write token; the sandbox never holds it either. Only `guard` does, and `guard` decides on facts
it fetches itself (I3).

## TrueForge capability map

We claim 5 capabilities. Memory is cut (needs a Zep key, adds no proof).

| Capability | How Nutshell uses it | Evidence for judges |
|---|---|---|
| **Tool Approval** (compulsory) | `require_approval_for_tools: ["post_verified_report"]` on the `guard` server, by tool name. `guard` re-validates after Allow (I3). | Stale-approval drill on video |
| **Sandboxed Code Execution** | Daytona environment `nutshell-env`; build script installs pinned Bun, clones this repo at a pinned SHA, `bun install --frozen-lockfile`. Egress restricted to a domain allow-list. | Gate 1 log; `docs/threat-model.md` |
| **Context Engineering** | Payload saved to a sandbox file, only metadata + 20-line preview in context; `large_tool_response` offload and `compaction` enabled. | Intake trace on video |
| **MCP Tools and Skills** | GitHub MCP from the catalog (read-only tools); custom `guard` MCP; 3 git-backed skills pinned to a SHA. | `agent/nutshell.agent.json` |
| **Sub-Agents** | Dynamic sub-agents (`create_sub_agent`, one level): Reducer (step 3) and Forensics (step 4) with JSON return contracts. | Trace on video |

## Isolation claim

Only what Gate 1 proves. Default claim: "candidate code runs in a Daytona sandbox with egress restricted to an
allow-list (`github.com, codeload.github.com, pypi.org, files.pythonhosted.org` plus hosts Gate 1 shows are needed)
`[DESIGN]`". If `unshare -rn` works inside the sandbox and candidate runs are shown to have no network, upgrade to
"no network during candidate execution `[MEASURED]`". If Daytona fails at Gate 1, fall back to the documented
non-isolated local runner and drop every isolation claim.

## Defaults that are not demo material

- Runaway candidate: 15 s timeout + process-group kill (NFR-01).
- GitHub outage: `out/fallback_brief.md` (FR-08).

## Gate decisions to record (issue #2)

TrueForge under `bunx` (Bun or Node fallback); Bun inside the sandbox; MCP SDK web-standard transport on `Bun.serve`
accepted by TrueForge at `http://localhost:8800/mcp`; hosts the build step needs.

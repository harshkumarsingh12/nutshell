# Gate 1 smoke results and runner decision

[Issue #5](https://github.com/harshkumarsingh12/nutshell/issues/5) covers NFR-05 and NFR-07.
The 04:00 IST cutoff on 12 December 2026 had passed when the smoke test ran.
During that test, TrueForge blocked guard registration.
Under [ADR 0004](adr/0004-sandbox-daytona-and-bun-core.md), use the **non-isolated local runner**.
No sandbox, egress restriction or offline execution claim applies.

## Evidence at [459e796](https://github.com/harshkumarsingh12/nutshell/commit/459e796)

| Check | Result |
|---|---|
| Local prerequisites | [MEASURED] Bun 1.4.5 passed `bun install --frozen-lockfile`, `bun core/src/cli.ts --help`, lint, typecheck and guard tests. |
| TrueForge UI | [MEASURED] `bunx @truefoundry/trueforge@latest` resolved to 0.189.0 and ran under Node 24.19.0. GET http://localhost:8790 returned HTTP 200. |
| Direct model tool call | [MEASURED] Groq `openai/gpt-oss-20b` completed a `ping` tool round trip with `pong`. Not yet verified: Tool calling through TrueForge. |
| Direct guard discovery | [MEASURED] With a blank GitHub token, `bun guard/src/server.ts` served HTTP MCP. `initialize` returned 200, `notifications/initialized` 202 and `tools/list` 200 with `post_verified_report` and `get_live_head`. Neither tool was invoked. |
| TrueForge guard registration | [MEASURED] POST to `/api/v1/settings/mcp-servers` for `http://localhost:8800/mcp` returned HTTP 400, `Outbound URL blocked for host "localhost"`. TrueForge could not list the tools. Transport compatibility remains unverified. |
| Daytona | [MEASURED] Authenticated `GET /api/sandbox` returned HTTP 200. Not yet verified: Environment build, required build hosts, in-sandbox `bun --version`, `python3 --version`, CLI help and `unshare -rn`. |
| GitHub catalog MCP | Not yet verified: Reading a fork issue through TrueForge. |

## Chosen model (FR-04, NFR-05)

[MEASURED] Follow-up comparison on `bug-1` (`tomlkit #571`, 2,259 lines) using
`bun benchmark/compare-models.ts --bug bug-1 --models openai/gpt-oss-20b,openai/gpt-oss-120b,qwen/qwen3.8-27b`
([`benchmark/model_comparison.json`](../benchmark/model_comparison.json)): Groq `openai/gpt-oss-20b` and
`openai/gpt-oss-120b` tied at 1/1 (100%) tool-call success, 1/1 verified candidate (20 lines), 68 total executions and
5 final lines, while `qwen/qwen3.8-27b` had 1/2 (50%) tool-call success (`tool_use_failed` on turn 1). Kept
`openai/gpt-oss-20b` (`nutshell-groq/gpt-oss-20b`) as the chosen free/open model.

## Run a trusted reproduction locally

[DESIGN] Use only reviewed code and inputs on a machine without sensitive data or credentials.
A temporary checkout and Python virtual environment leave host files and networking accessible.
Keep untrusted issue payloads out of this workflow. No provider keys or GitHub token are needed.

From the Nutshell root, install dependencies with `bun install --frozen-lockfile`.
Create a fresh temporary checkout of the reviewed target at a pinned revision. Create a venv
outside the checkout with `python -m venv <temporary-venv>`, activate it and install the
target's reviewed dependencies according to its own instructions. For a target with a reviewed
`repro.py` in its root, replace the paths below and run from the Nutshell root.

```sh
bun core/src/cli.ts signature --repo-dir "/absolute/path/to/checkout" --cmd "python repro.py {input}" --env "PYTHONPATH={repo}" --input "/absolute/path/to/payload.md" --out "/absolute/path/to/baseline_signature.json"
```

Inspect the signature or the CLI's `CANNOT_REPRODUCE` result. Record the target revision,
command and **non-isolated local runner** label alongside the result. This recipe was not
exercised by the CLI help check.

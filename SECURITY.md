# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on this repository
(**Security → Report a vulnerability**), or contact the maintainer [@harshkumarsingh12](https://github.com/harshkumarsingh12).
We aim to acknowledge reports within 48 hours during the hackathon window.

## Supported versions

Only the latest commit on `main` and the `v0.1.0-prototype` tag.

## Design

Nutshell runs untrusted code (bug payloads and old commits of third-party libraries) and holds a GitHub write token.
How we contain that is documented in [`docs/threat-model.md`](docs/threat-model.md). In short:

- [Gate 1](docs/gate-1.md) selected the non-isolated local runner: candidate code runs on the host with a 15 s
  timeout (process-group kill and a 512 MB address-space cap on Linux only) and no sandbox or egress control. Run only
  reviewed code and inputs, on a machine without secrets on disk.
- Candidate runs receive only an allow-listed environment, so keys loaded from `.env` are not passed to them as
  environment variables.
- The GitHub token lives only in the `guard` MCP server, outside the model's reach. It is a
  fine-grained PAT limited to our forks with Issues read/write.
- `guard` refuses writes to any repo not on `ALLOWED_TARGET_REPOS`, and refuses stale approvals.
- No secrets in git: `.env` is ignored, and CI runs gitleaks on every push and pull request.

## Scope

In scope: `guard`, `@nutshell/core`, the agent instructions and skills, CI workflows.
Out of scope: TrueForge, Daytona, the GitHub MCP server and the libraries under test (report to their maintainers).

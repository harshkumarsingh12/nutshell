#!/usr/bin/env bun
/**
 * Config as code for TrueForge (issue #18). Reproduces the whole agent setup against a running TrueForge:
 *
 *   bunx @truefoundry/trueforge@latest          # in another terminal
 *   bun guard/src/server.ts                     # in another terminal
 *   bun scripts/bootstrap-trueforge.ts --sha <pinned commit>
 *
 * Field names follow TrueForge's docs/openapi.json (checked 2026-12-12). Every step is an idempotent PUT where
 * the API offers one.
 *
 * TODO(#18), in order:
 *  1. PUT  /api/v1/settings/model-providers   free/open model provider from MODEL_PROVIDER_API_KEY (NFR-05)
 *  2. PUT  /api/v1/settings/sandbox-providers Daytona with DAYTONA_API_KEY
 *  3. PUT  /api/v1/sandbox-environments       manifest below: build script installs pinned Bun, clones this repo at
 *                                             --sha, runs `bun install --frozen-lockfile`; domain allow-list
 *     then poll GET /api/v1/sandbox-environments/nutshell-env until status is Ready
 *  4. PUT  /api/v1/settings/mcp-servers       `github` (catalog entry, read-only use) and `guard` (remote,
 *                                             http://localhost:${GUARD_PORT}/mcp)
 *  5. PUT  /api/v1/settings/skills            3 git skills from this repo, ref = --sha (NFR-03)
 *  6. POST /api/v1/agents (or PUT /api/v1/agents/{id}) with agent/nutshell.agent.json, instructions injected from
 *     agent/instructions.md
 *  7. print the agent URL in the TrueForge UI
 */

export const REPO_URL = "https://github.com/harshkumarsingh12/nutshell";
export const SKILLS = ["failure-signature", "slippage-guarded-shrink", "flake-confidence"] as const;

/** Runtime egress allow-list. Gate 1 (#5) appends what is proven necessary and records build-only hosts. */
export const DOMAIN_ALLOW_LIST = ["github.com", "codeload.github.com", "pypi.org", "files.pythonhosted.org"];

export function buildScript(sha: string, bunVersion: string): string {
  return [
    "set -ex",
    `curl -fsSL https://bun.sh/install | bash -s "bun-v${bunVersion}"`,
    'export PATH="$HOME/.bun/bin:$PATH"',
    `git clone ${REPO_URL}.git /opt/nutshell`,
    `git -C /opt/nutshell checkout ${sha}`,
    "cd /opt/nutshell && bun install --frozen-lockfile",
    "bun core/src/cli.ts --help",
    "python3 --version",
  ].join("\n");
}

export function sandboxEnvironment(sha: string, bunVersion: string) {
  return {
    manifest: {
      name: "nutshell-env",
      image: { type: "build", build_script: buildScript(sha, bunVersion) },
      resources: { cpu: 2, memory: 2, disk: 5 },
      networking: { domain_allow_list: DOMAIN_ALLOW_LIST.join(",") },
    },
  };
}

export function skillManifest(name: (typeof SKILLS)[number], sha: string) {
  return { manifest: { type: "git", name, url: REPO_URL, path: `skills/${name}`, ref: sha, description: name } };
}

if (import.meta.main) {
  console.error("not implemented: issue #18 (see the TODO list at the top of scripts/bootstrap-trueforge.ts)");
  process.exit(2);
}

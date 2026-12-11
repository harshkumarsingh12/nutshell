#!/usr/bin/env bun
/**
 * guard: the only custom MCP server and the only holder of the GitHub write token (ADR 0003).
 * Run: `bun guard/src/server.ts` → streamable HTTP at http://localhost:${GUARD_PORT:-8800}/mcp
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { GuardPostInput, type GuardPostOutput } from "@nutshell/core";

export const TOOL_POST = "post_verified_report";
export const TOOL_HEAD = "get_live_head";

/** FR-10: parse ALLOWED_TARGET_REPOS. Empty means nothing is allowed (fail closed). */
export function allowedRepos(env: string | undefined): Set<string> {
  return new Set(
    (env ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * FR-08/09/10. Validation order is fixed; the first failure returns its error code and writes nothing.
 */
export async function postVerifiedReport(_input: GuardPostInput): Promise<GuardPostOutput> {
  // TODO(FR-10) 1. repo ∈ allowedRepos(ALLOWED_TARGET_REPOS), else REPO_NOT_ALLOWED
  // TODO(FR-08) 2. GET /repos/{repo}/issues/{n}: state === "open", else ISSUE_CLOSED
  // TODO(FR-09) 3. live HEAD of default branch === bound_head_sha, else STALE_APPROVAL_REJECTED (+ live_head_sha)
  // TODO(FR-08) 4. body_markdown contains reproducer_sha256, else HASH_MISMATCH
  // TODO(FR-08) 5. POST the comment
  // TODO(FR-08) 6. apply labels; on failure DELETE the comment (all-or-nothing) and return GITHUB_ERROR
  // TODO(FR-08) 7. return { ok: true, comment_url, labels_applied, head_sha }
  // TODO(FR-08) on any GitHub failure: write body to out/fallback_brief.md, return GITHUB_ERROR + fallback_path
  throw new Error("not implemented: FR-08");
}

/** FR-09: read-only. Live HEAD SHA of the repo's default branch, so the agent can bind it before approval. */
export async function getLiveHead(_repo: string): Promise<{ repo: string; head_sha: string }> {
  // TODO(FR-09) 1. repo ∈ allow-list  2. GET /repos/{repo} → default_branch  3. GET /repos/{repo}/commits/{branch} → sha
  throw new Error("not implemented: FR-09");
}

const asText = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

export function createServer(): McpServer {
  const server = new McpServer({ name: "nutshell-guard", version: "0.0.0" });

  server.registerTool(
    TOOL_POST,
    {
      title: "Post verified report",
      description:
        "Post the Maintainer Brief as a comment and apply labels on an allow-listed fork issue. Re-validates live state " +
        "first and refuses with STALE_APPROVAL_REJECTED if HEAD moved since the brief was computed.",
      inputSchema: GuardPostInput.shape,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async (input) => asText(await postVerifiedReport(input)),
  );

  server.registerTool(
    TOOL_HEAD,
    {
      title: "Get live HEAD",
      description: "Return the current HEAD SHA of an allow-listed repo's default branch.",
      inputSchema: GuardPostInput.pick({ repo: true }).shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ repo }) => asText(await getLiveHead(repo)),
  );

  return server;
}

/** Stateless: a fresh server and transport per request. */
async function handle(req: Request): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await createServer().connect(transport);
  return transport.handleRequest(req);
}

if (import.meta.main) {
  const port = Number(process.env.GUARD_PORT ?? 8800);
  Bun.serve({
    port,
    hostname: "127.0.0.1",
    routes: {
      "/mcp": handle,
      "/healthz": new Response("ok"),
    },
    fetch: () => new Response("not found", { status: 404 }),
  });
  console.log(`guard MCP listening on http://127.0.0.1:${port}/mcp`);
}

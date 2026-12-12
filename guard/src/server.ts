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

export interface GuardDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  token: string;
  allowed: Set<string>;
  /** Where the brief is written when GitHub cannot be reached (FR-08). */
  fallbackDir: string;
}

export function envDeps(): GuardDeps {
  return {
    fetch: (url, init) => fetch(url, init),
    token: process.env.GITHUB_TOKEN ?? "",
    allowed: allowedRepos(process.env.ALLOWED_TARGET_REPOS),
    fallbackDir: "out",
  };
}

class GitHubError extends Error {}

async function gh<T>(deps: GuardDeps, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await deps.fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${deps.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "nutshell-guard",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new GitHubError(`${method} ${path}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new GitHubError(`${method} ${path}: HTTP ${res.status}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

async function liveHead(deps: GuardDeps, repo: string): Promise<string> {
  const { default_branch } = await gh<{ default_branch: string }>(deps, "GET", `/repos/${repo}`);
  const { sha } = await gh<{ sha: string }>(
    deps,
    "GET",
    `/repos/${repo}/commits/${encodeURIComponent(default_branch)}`,
  );
  return sha;
}

const refuse = (error: GuardPostOutput & { ok: false }) => error;

/**
 * FR-08/09/10. Validation order is fixed: allow-list → issue open → live HEAD = bound HEAD → reproducer hash in
 * body → comment → labels → URL. The first failure returns its error code and writes nothing. If labelling fails the
 * comment is deleted (all-or-nothing). If GitHub fails, the brief goes to out/fallback_brief.md.
 */
export async function postVerifiedReport(
  rawInput: GuardPostInput,
  deps: GuardDeps = envDeps(),
): Promise<GuardPostOutput> {
  const input = GuardPostInput.parse(rawInput);
  const { repo, issue_number, bound_head_sha, reproducer_sha256, body_markdown, labels } = input;
  if (!deps.allowed.has(repo.toLowerCase())) {
    return refuse({ ok: false, error: "REPO_NOT_ALLOWED", detail: `${repo} is not in ALLOWED_TARGET_REPOS` });
  }
  try {
    const issue = await gh<{ state: string }>(deps, "GET", `/repos/${repo}/issues/${issue_number}`);
    if (issue.state !== "open") {
      return refuse({ ok: false, error: "ISSUE_CLOSED", detail: `${repo}#${issue_number} is ${issue.state}` });
    }
    const head = await liveHead(deps, repo);
    if (head !== bound_head_sha) {
      return refuse({
        ok: false,
        error: "STALE_APPROVAL_REJECTED",
        detail: `HEAD moved from ${bound_head_sha.slice(0, 12)} to ${head.slice(0, 12)} after the brief was computed; re-verify and ask for approval again`,
        live_head_sha: head,
      });
    }
    if (!body_markdown.includes(reproducer_sha256)) {
      return refuse({
        ok: false,
        error: "HASH_MISMATCH",
        detail: "the body does not contain the verified reproducer sha256",
      });
    }
    const comment = await gh<{ id: number; html_url: string }>(
      deps,
      "POST",
      `/repos/${repo}/issues/${issue_number}/comments`,
      {
        body: body_markdown,
      },
    );
    if (labels.length) {
      try {
        await gh(deps, "POST", `/repos/${repo}/issues/${issue_number}/labels`, { labels });
      } catch (e) {
        await gh(deps, "DELETE", `/repos/${repo}/issues/comments/${comment.id}`).catch(() => {});
        throw e;
      }
    }
    return { ok: true, comment_url: comment.html_url, labels_applied: labels, head_sha: head };
  } catch (e) {
    if (!(e instanceof GitHubError)) throw e;
    const fallback_path = `${deps.fallbackDir}/fallback_brief.md`;
    await Bun.write(fallback_path, body_markdown);
    return { ok: false, error: "GITHUB_ERROR", detail: e.message, fallback_path };
  }
}

/** FR-09: read-only. Live HEAD SHA of an allow-listed repo's default branch, so the agent can bind it. */
export async function getLiveHead(
  repo: string,
  deps: GuardDeps = envDeps(),
): Promise<{ repo: string; head_sha: string }> {
  if (!deps.allowed.has(repo.toLowerCase()))
    throw new Error(`REPO_NOT_ALLOWED: ${repo} is not in ALLOWED_TARGET_REPOS`);
  return { repo, head_sha: await liveHead(deps, repo) };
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

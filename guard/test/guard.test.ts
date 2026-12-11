import { describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { allowedRepos, createServer, TOOL_HEAD, TOOL_POST } from "../src/server.ts";

describe("guard tool surface", () => {
  // TrueForge requires approval by tool name, so the names and annotations are part of the contract.
  test("exposes post_verified_report (destructive) and get_live_head (read-only)", async () => {
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await createServer().connect(serverT);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(clientT);
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(Object.keys(byName).sort()).toEqual([TOOL_HEAD, TOOL_POST].sort());
    expect(byName[TOOL_POST]?.annotations?.destructiveHint).toBe(true);
    expect(byName[TOOL_HEAD]?.annotations?.readOnlyHint).toBe(true);
    await client.close();
  });

  test("an empty allow-list allows nothing (fail closed)", () => {
    expect(allowedRepos(undefined).size).toBe(0);
    expect(allowedRepos(" , ").size).toBe(0);
  });
});

describe("FR-08 guarded post", () => {
  test.todo(
    "FR-08: Given all checks pass, When the tool runs, Then one comment and the labels exist and the comment URL is returned",
  );
  test.todo(
    "FR-08: Given the reproducer hash is absent from the body, When the tool runs, Then it returns HASH_MISMATCH and posts nothing",
  );
  test.todo("FR-08: Given the issue is closed, When the tool runs, Then it returns ISSUE_CLOSED and posts nothing");
  test.todo(
    "FR-08: Given labelling fails after the comment is posted, When the tool runs, Then the comment is deleted and GITHUB_ERROR is returned",
  );
  test.todo(
    "FR-08: Given GitHub returns 5xx, When the tool runs, Then it returns GITHUB_ERROR with fallback_path and out/fallback_brief.md exists",
  );
});

describe("FR-09 stale HEAD", () => {
  test.todo(
    "FR-09: Given live HEAD differs from bound_head_sha, When the tool runs after Allow, Then it returns STALE_APPROVAL_REJECTED with live_head_sha and posts nothing",
  );
});

describe("FR-10 allow-list", () => {
  test.todo(
    "FR-10: Given ALLOWED_TARGET_REPOS=team/fork-a, When a post targets upstream/lib, Then it returns REPO_NOT_ALLOWED",
  );
  test.todo("FR-10: Given ALLOWED_TARGET_REPOS is empty, When any post runs, Then it is refused");
  test.todo("FR-10: Given a repo differing only in case, When checked, Then it matches the allow-list");
});

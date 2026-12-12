import { expect, test } from "bun:test";
import { Bisect, Reduction, Verdict } from "../core/src/schemas.ts";
import bisect from "../core/test/fixtures/bisect.json";
import reduction from "../core/test/fixtures/reduction.json";
import verdict from "../core/test/fixtures/verdict.json";
import { fullAgentPayload } from "./full-agent.ts";

test("full design restricts GitHub reads and requires explicit guard approval", async () => {
  await expect(fullAgentPayload("unqualified")).rejects.toThrow("provider/model");
  const { manifest } = await fullAgentPayload("fixture/model");
  expect(manifest.model).toEqual({ type: "fixed", name: "fixture/model" });
  expect(manifest.mcp_servers).toEqual([
    { name: "github", enable_tools: ["@read-only"] },
    {
      name: "guard",
      enable_tools: ["post_verified_report", "get_live_head"],
      preload: true,
      require_approval_for_tools: ["post_verified_report"],
    },
  ]);
  expect(manifest.config.sandbox).toEqual({ enabled: true, environment_name: "nutshell-env" });
  expect(manifest.config.dynamic_sub_agents.enabled).toBe(true);
  expect(manifest.skills.map(({ name }) => name)).toEqual([
    "failure-signature",
    "slippage-guarded-shrink",
    "flake-confidence",
  ]);
});

test("mandatory delegation examples match the core artifact projections", async () => {
  const {
    manifest: { instructions },
  } = await fullAgentPayload("fixture/model");
  const examples = [...instructions.matchAll(/```json([\s\S]*?)```/g)].map((match) => JSON.parse(match[1] ?? ""));
  const { baseline_signature_sha256: _, ...reducer } = Reduction.parse(reduction);
  const result = Bisect.parse(bisect);
  expect(instructions).toContain("must delegate to **Reducer**");
  expect(instructions).toContain("must delegate to **Forensics**");
  expect(examples).toEqual([
    reducer,
    {
      culprit_sha: result.culprit_sha,
      bisect_status: result.status,
      counts: result.counts,
      verdict_status: Verdict.parse(verdict).status,
      verdict_path: "verdict.json",
    },
  ]);
});

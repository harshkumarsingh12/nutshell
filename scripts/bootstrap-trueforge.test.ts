import { expect, test } from "bun:test";
import { applyPlan, plan, SKILLS } from "./bootstrap-trueforge.ts";

const sha = "a".repeat(40);
const env = { MODEL_PROVIDER_API_KEY: "model-test", GITHUB_READ_ONLY_TOKEN: "read-test" };
test("offline plan pins each skill and the inactive build", () => {
  for (const bad of ["", "main", "a".repeat(39), `${sha};`]) expect(() => plan(bad)).toThrow();
  const setup = plan(sha);
  expect(setup.skills.map((x) => x.manifest.ref)).toEqual(SKILLS.map(() => sha));
  expect(setup.inactiveSandbox.manifest.image.build_script).toContain(`checkout ${sha}`);
  expect(JSON.stringify(setup)).not.toContain("api_key");
  expect(setup.agent.manifest.skills).toEqual([]);
  expect(setup.agent.manifest.config.sandbox).toEqual({ enabled: false });
  expect(setup.agent.manifest.mcp_servers).toEqual([{ name: "nutshell-github", enable_tools: ["@read-only"] }]);
});

test("create then reconcile exact names, including paginated agents", async () => {
  const setup = plan(sha);
  const methods: string[] = [];
  const stored = new Map<string, Map<string, unknown>>();
  async function request(url: string, init: RequestInit) {
    expect(init.redirect).toBe("error");
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace("/api/v1/", "").replace("agents/id1", "agents");
    expect(["agents", "settings/model-providers", "settings/mcp-servers", "settings/skills"]).toContain(path);
    const rows = stored.get(path) ?? new Map();
    stored.set(path, rows);
    if (init.method === "GET") {
      if (path === "agents" && !searchParams.has("page_token"))
        return Response.json({ data: [{ name: "nutshell-intake-other" }], pagination: { next_page_token: "next" } });
      return Response.json({ data: [...rows.values()], pagination: {} });
    }
    const body = JSON.parse(String(init.body));
    methods.push(String(init.method));
    if (path === "settings/mcp-servers") {
      expect(body.manifest.auth.headers).toEqual({ Authorization: "Bearer read-test", "X-MCP-Readonly": "true" });
    }
    if (path === "agents" && init.method === "PUT") {
      expect(pathname).toEndWith("/agents/id1");
      expect(body.name).toBeUndefined();
    }
    const name = path === "agents" ? setup.agent.name : body.manifest.name;
    rows.set(name, { name, id: "id1", manifest: body.manifest });
    return Response.json({});
  }
  await applyPlan(setup, env, request);
  await applyPlan(plan("b".repeat(40)), env, request);
  expect(methods).toEqual([...Array(6).fill("POST"), ...Array(6).fill("PUT")]);
});
test("reject invalid credentials and remote destinations before fetch", async () => {
  let count = 0;
  for (const extra of [
    { GITHUB_TOKEN: "read-test" },
    { GITHUB_READ_ONLY_TOKEN: "" },
    { TRUEFORGE_URL: "https://example.com" },
  ]) {
    await expect(
      applyPlan(plan(sha), { ...env, ...extra }, async () => {
        count++;
        return Response.json({});
      }),
    ).rejects.toThrow();
  }
  expect(count).toBe(0);
});
test("HTTP failure stops setup without echoing response secrets", async () => {
  let count = 0;
  await expect(
    applyPlan(plan(sha), env, async () => {
      count++;
      return new Response("sensitive", { status: 400 });
    }),
  ).rejects.toThrow(/^TrueForge GET agents returned HTTP 400$/);
  expect(count).toBe(1);
});

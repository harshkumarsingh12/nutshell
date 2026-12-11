import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { contractsDir, renderContract } from "../src/contracts.ts";
import { contracts } from "../src/schemas.ts";

const root = new URL("../../", import.meta.url);
const fixtures = new URL("fixtures/", import.meta.url);

describe("sanity", () => {
  test("the CLI prints help and exits 0", () => {
    const res = Bun.spawnSync([process.execPath, "core/src/cli.ts", "--help"], { cwd: fileURLToPath(root) });
    expect(res.exitCode).toBe(0);
    const out = res.stdout.toString();
    for (const cmd of ["signature", "reduce", "bisect", "flake", "brief"]) expect(out).toContain(cmd);
  });

  test("the zod schemas accept every sample fixture", async () => {
    const names = readdirSync(fixtures).filter((f) => f.endsWith(".json"));
    expect(names.length).toBe(Object.keys(contracts).length);
    for (const file of names) {
      const name = file.replace(/\.json$/, "") as keyof typeof contracts;
      const data = await Bun.file(new URL(file, fixtures)).json();
      const parsed = contracts[name].safeParse(data);
      if (!parsed.success) throw new Error(`${file}: ${parsed.error.message}`);
    }
  });

  test("committed contracts match the zod schemas (run `bun run contracts`)", async () => {
    for (const name of Object.keys(contracts) as (keyof typeof contracts)[]) {
      const committed = await Bun.file(new URL(`${name}.json`, contractsDir)).text();
      expect(committed.replace(/\r\n/g, "\n")).toBe(renderContract(name));
    }
  });
});

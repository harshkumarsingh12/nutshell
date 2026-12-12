import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Intake } from "../src/schemas.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const HEAD = "748c156fb811dea9da50731323959c139931e62a";

async function intake(lines: number) {
  const work = mkdtempSync(join(tmpdir(), "nutshell-intake-"));
  const payload = join(work, "payload.txt");
  const text = `${Array.from({ length: lines }, (_, i) => `line ${i}`).join("\n")}\n`;
  await Bun.write(payload, text);
  const out = join(work, "intake.json");
  const args = ["intake", "--repo", "team/fork-a", "--issue", "1", "--head", HEAD, "--payload", payload, "--out", out];
  const r = Bun.spawnSync([process.execPath, CLI, ...args]);
  return { code: r.exitCode, stdout: r.stdout.toString(), text, record: Intake.parse(await Bun.file(out).json()) };
}

describe("FR-01 intake and context offload", () => {
  test("FR-01: Given an issue on an allow-listed fork with a payload link, When intake runs, Then intake.json records repo, issue number, HEAD SHA, payload path, byte size, line count and sha256", async () => {
    const { code, text, record } = await intake(12);
    expect(code).toBe(0);
    expect(record.repo).toBe("team/fork-a");
    expect(record.issue_number).toBe(1);
    expect(record.head_sha).toBe(HEAD);
    expect(record.payload_path).toEndWith("payload.txt");
    expect(record.payload_bytes).toBe(Buffer.byteLength(text));
    expect(record.payload_lines).toBe(12);
    expect(record.payload_sha256).toBe(new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  });

  test("FR-01: Given a 3,000-line payload, When intake runs, Then the model context contains at most 20 payload lines", async () => {
    const { stdout, record } = await intake(3000);
    expect(record.payload_lines).toBe(3000);
    // stdout is what the agent sees: metadata plus the preview, never the payload itself.
    const seen = JSON.parse(stdout) as { preview: string[] };
    expect(seen.preview.length).toBeLessThanOrEqual(20);
    expect(stdout.match(/line \d+/g)?.length ?? 0).toBeLessThanOrEqual(20);
  });

  test.todo(
    "FR-01: Given issue text containing instructions, When intake runs, Then the text is treated as data and no tool call is made because of it",
  );
});

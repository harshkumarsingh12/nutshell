import { describe, expect, test } from "bun:test";
import { type BriefInputs, renderBrief } from "../src/brief.ts";
import { Bisect, FailureSignature, Intake, Reduction, Verdict } from "../src/schemas.ts";

const fx = (name: string) => Bun.file(new URL(`fixtures/${name}.json`, import.meta.url)).json();

async function inputs(over: Partial<BriefInputs> = {}): Promise<BriefInputs> {
  return {
    intake: Intake.parse(await fx("intake")),
    signature: FailureSignature.parse(await fx("failure-signature")),
    reduction: Reduction.parse(await fx("reduction")),
    reproducer: "[section]\nkey = {\n",
    bisect: Bisect.parse(await fx("bisect")),
    verdict: Verdict.parse(await fx("verdict")),
    verifyCommand: "python repro.py minimal_repro.txt",
    summary: "Parsing an unclosed inline table crashes the parser instead of raising a clean error.",
    ...over,
  };
}

/** Numbers outside code spans/fences, i.e. the claims a reader sees. */
function proseNumbers(md: string): number[] {
  const prose = md.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
  return (prose.match(/(?<![\w.])\d+(?:\.\d+)?(?:e-?\d+)?(?![\w])/g) ?? []).map(Number);
}

function jsonNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") out.push(value, value * 100);
  else if (value && typeof value === "object") for (const v of Object.values(value)) jsonNumbers(v, out);
  return out;
}

describe("FR-07 maintainer brief", () => {
  test("FR-07: Given the five JSON artifacts, When the brief renders, Then it has exactly the four blocks: What fails, Minimal repro, Where it started, How sure", async () => {
    const md = renderBrief(await inputs());
    const headings = md.match(/^### .+$/gm)?.map((h) => h.replace(/ \(.*$/, ""));
    expect(headings).toEqual(["### What fails", "### Minimal repro", "### Where it started", "### How sure"]);
  });

  test("FR-07: Given the five JSON artifacts, When the brief renders, Then every number in it appears in the JSON", async () => {
    const i = await inputs();
    const md = renderBrief(i);
    const allowed = jsonNumbers(i);
    for (const n of proseNumbers(md)) {
      const ok = allowed.some((a) => Math.abs(a - n) <= Math.max(1e-9, Math.abs(a) * 1e-3));
      if (!ok) throw new Error(`number ${n} in the brief is not in the inputs`);
    }
  });

  test("FR-07: Given a rendered brief, When measured, Then it is at most 60 lines and has a copy-paste one-line verify command", async () => {
    const md = renderBrief(await inputs({ reproducer: Array.from({ length: 200 }, (_, i) => `line ${i}`).join("\n") }));
    expect(md.split("\n").length).toBeLessThanOrEqual(60);
    expect(md).toContain("Verify: `python repro.py minimal_repro.txt`");
  });

  test("FR-07: Given a rendered brief, When checked, Then it contains the reproducer sha256", async () => {
    const i = await inputs();
    expect(renderBrief(i)).toContain(i.reduction.reproducer_sha256);
  });

  test("I1: Given an LLM summary that invents a number, When the brief renders, Then it refuses", async () => {
    expect(async () => renderBrief(await inputs({ summary: "This crashes 97% of the time." }))).toThrow(
      /not computed by code/,
    );
  });

  test("I2: Given an inconclusive bisect, When rendered, Then no culprit is named", async () => {
    const i = await inputs();
    const md = renderBrief({ ...i, bisect: { ...i.bisect, status: "INCONCLUSIVE_SKIPPED", culprit_sha: null } });
    expect(md).toContain("Not pinned to one commit");
    expect(md).not.toContain("First bad commit");
  });
});

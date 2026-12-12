import { describe, expect, test } from "bun:test";
import {
  applyCut,
  buildUserPrompt,
  type CandidateVerifier,
  DEFAULT_PROMPT_PATH,
  evaluateModel,
  type FetchLike,
  formatComparisonMarkdown,
  parseCutArgs,
} from "../../benchmark/compare-models.ts";
import { MAX_LLM_CANDIDATES } from "../src/reduce.ts";
import type { FailureSignature } from "../src/schemas.ts";

const baseline: FailureSignature = {
  kind: "exception",
  exception_type: "ParseError",
  normalized_message: 'Key "lint" already exists. at line <N> col <N>',
  top_frames: ["tomlkit.api:parse", "tomlkit.parser:parse"],
  exit_code: 1,
  signature_sha256: "a".repeat(64),
  normalizer_version: "1",
};

function makePayload(n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    if (i === Math.floor(n / 2)) return "NEED-A lint";
    if (i === Math.floor(n / 2) + 2) return "NEED-B lint";
    return `filler_${i} = ${i}`;
  });
}

const twoLineVerifier: CandidateVerifier = async (lines) => {
  const a = lines.includes("NEED-A lint");
  const b = lines.includes("NEED-B lint");
  if (a && b) return { outcome: "keeps-signature", observed: 'ParseError: Key "lint" already exists.' };
  if (a || b) return { outcome: "slippage", observed: "ValueError: partial" };
  return { outcome: "passes", observed: "exit 0 (no failure)" };
};

function mockChat(responses: Array<{ status?: number; body: unknown }>): FetchLike {
  let i = 0;
  return async () => {
    const next = responses[Math.min(i++, responses.length - 1)] ?? {
      body: { choices: [{ message: { content: "done" } }] },
    };
    return new Response(JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  };
}

describe("FR-04 semantic reduction prompt and model comparison", () => {
  test("FR-04: committed semantic reduction prompt documents budget, slippage and untrusted-data rules", async () => {
    const prompt = await Bun.file(DEFAULT_PROMPT_PATH).text();
    expect(prompt).toContain("propose_cut");
    expect(prompt).toContain("8");
    expect(prompt).toContain("2 consecutive misses");
    expect(prompt).toContain("slippage");
    expect(prompt.toLowerCase()).toContain("untrusted");
  });

  test("FR-01: buildUserPrompt includes at most 20 preview lines even for a 3,000-line payload", () => {
    const lines = Array.from({ length: 3000 }, (_, i) => `line_${i}`);
    const prompt = buildUserPrompt({
      bugId: "bug-1",
      payloadName: "payload.toml",
      payloadBytes: 30_000,
      payloadLines: lines,
      baseline,
    });
    expect(prompt).toContain("line_0");
    expect(prompt).toContain("line_19");
    expect(prompt).not.toContain("line_20");
    expect(prompt).toContain(baseline.signature_sha256);
  });

  test("parseCutArgs validates strategies and rejects malformed inputs", () => {
    expect(parseCutArgs('{"strategy":"keep_matching","pattern":"lint","context_lines":3}')).toEqual({
      ok: true,
      value: {
        strategy: "keep_matching",
        pattern: "lint",
        context_lines: 3,
        start_line: undefined,
        end_line: undefined,
        content: undefined,
        rationale: undefined,
      },
    });
    expect(parseCutArgs("not json").ok).toBe(false);
    expect(parseCutArgs('{"strategy":"unknown"}').ok).toBe(false);
    expect(parseCutArgs('{"strategy":"keep_matching"}').ok).toBe(false);
    expect(parseCutArgs('{"strategy":"line_range","start_line":5,"end_line":2}').ok).toBe(false);
    expect(parseCutArgs('{"strategy":"literal","content":"   "}').ok).toBe(false);
  });

  test("applyCut supports keep_matching, drop_matching, line_range and literal", () => {
    const lines = ["a", "b", "match me", "c", "d"];
    expect(applyCut(lines, { strategy: "keep_matching", pattern: "match", context_lines: 1 })).toEqual({
      ok: true,
      lines: ["b", "match me", "c"],
    });
    expect(applyCut(lines, { strategy: "drop_matching", pattern: "^[ab]$" })).toEqual({
      ok: true,
      lines: ["match me", "c", "d"],
    });
    expect(applyCut(lines, { strategy: "line_range", start_line: 2, end_line: 4 })).toEqual({
      ok: true,
      lines: ["b", "match me", "c"],
    });
    expect(applyCut(lines, { strategy: "literal", content: "x\ny\n" })).toEqual({
      ok: true,
      lines: ["x", "y"],
    });
    expect(applyCut(lines, { strategy: "keep_matching", pattern: "[invalid" }).ok).toBe(false);
    expect(applyCut(lines, { strategy: "keep_matching", pattern: "missing" }).ok).toBe(false);
  });

  test("FR-04: successful LLM cut feeds a small verified candidate into ddmin", async () => {
    const payload = makePayload(200);
    const entry = await evaluateModel({
      model: "mock/good-model",
      provider: "groq",
      baseUrl: "https://example.invalid/v1",
      apiKey: "test-key",
      bugId: "bug-1",
      payloadName: "payload.toml",
      payloadLines: payload,
      payloadBytes: payload.join("\n").length,
      baseline,
      systemPrompt: "system",
      promptPath: DEFAULT_PROMPT_PATH,
      commitSha: "deadbeef1234",
      command: "bun benchmark/compare-models.ts --bug bug-1",
      verifyCandidate: twoLineVerifier,
      request: mockChat([
        {
          body: {
            choices: [
              {
                message: {
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: {
                        name: "propose_cut",
                        arguments: JSON.stringify({ strategy: "keep_matching", pattern: "lint", context_lines: 1 }),
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
        { body: { choices: [{ message: { content: "Handing off to ddmin." } }] } },
      ]),
    });

    expect(entry.tool_calls_attempted).toBe(1);
    expect(entry.tool_calls_succeeded).toBe(1);
    expect(entry.tool_call_success_rate).toBe(1);
    expect(entry.llm_candidates_tested).toBe(1);
    expect(entry.verified_candidates).toBe(1);
    expect(entry.llm_best_lines).toBe(5);
    expect(entry.final_lines).toBe(2);
    expect(entry.minimality).toBe("locally-1-minimal");
    expect(entry.signature_integrity).toBe(true);
  });

  test("FR-04: zero valid LLM candidates or slippage misses still fall back to ddmin on the original input", async () => {
    const payload = makePayload(60);
    const entry = await evaluateModel({
      model: "mock/noisy-model",
      provider: "groq",
      baseUrl: "https://example.invalid/v1",
      apiKey: "test-key",
      bugId: "bug-1",
      payloadName: "payload.toml",
      payloadLines: payload,
      payloadBytes: payload.join("\n").length,
      baseline,
      systemPrompt: "system",
      promptPath: DEFAULT_PROMPT_PATH,
      commitSha: "deadbeef1234",
      command: "bun benchmark/compare-models.ts --bug bug-1",
      verifyCandidate: twoLineVerifier,
      request: mockChat([
        { status: 400, body: { error: { code: "tool_use_failed", message: "bad json" } } },
        {
          body: {
            choices: [
              {
                message: {
                  tool_calls: [
                    {
                      id: "call_bad",
                      type: "function",
                      function: { name: "propose_cut", arguments: "{broken" },
                    },
                    {
                      id: "call_slip",
                      type: "function",
                      function: {
                        name: "propose_cut",
                        arguments: JSON.stringify({ strategy: "literal", content: "NEED-A lint" }),
                      },
                    },
                    {
                      id: "call_pass",
                      type: "function",
                      function: {
                        name: "propose_cut",
                        arguments: JSON.stringify({ strategy: "literal", content: "harmless" }),
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ]),
    });

    // 1 API tool_use_failed + 1 malformed JSON + 2 valid tool calls = 4 attempted, 2 succeeded.
    expect(entry.tool_calls_attempted).toBe(4);
    expect(entry.tool_calls_succeeded).toBe(2);
    expect(entry.tool_call_success_rate).toBe(0.5);
    expect(entry.llm_candidates_tested).toBe(2);
    expect(entry.verified_candidates).toBe(0);
    expect(entry.llm_slippage_rejected).toBe(1);
    expect(entry.llm_best_lines).toBeNull();
    expect(entry.final_lines).toBe(2);
    expect(entry.signature_integrity).toBe(true);
    expect(formatComparisonMarkdown([entry])).toContain("[MEASURED]");
    expect(formatComparisonMarkdown([entry])).toContain("none (fallback to ddmin)");
  });

  test("FR-04: code enforces the 8-candidate LLM budget even when a model batches more calls", async () => {
    const payload = makePayload(50);
    const batch = Array.from({ length: MAX_LLM_CANDIDATES + 3 }, (_, i) => ({
      id: `call_${i}`,
      type: "function" as const,
      function: {
        name: "propose_cut",
        arguments: JSON.stringify({ strategy: "line_range", start_line: 1, end_line: 50 - i }),
      },
    }));
    const entry = await evaluateModel({
      model: "mock/batch-model",
      provider: "groq",
      baseUrl: "https://example.invalid/v1",
      apiKey: "test-key",
      bugId: "bug-1",
      payloadName: "payload.toml",
      payloadLines: payload,
      payloadBytes: payload.join("\n").length,
      baseline,
      systemPrompt: "system",
      promptPath: DEFAULT_PROMPT_PATH,
      commitSha: "deadbeef1234",
      command: "bun benchmark/compare-models.ts --bug bug-1",
      verifyCandidate: twoLineVerifier,
      request: mockChat([{ body: { choices: [{ message: { tool_calls: batch } }] } }]),
    });

    expect(entry.llm_candidates_tested).toBe(MAX_LLM_CANDIDATES);
    expect(entry.final_lines).toBe(2);
  });
});

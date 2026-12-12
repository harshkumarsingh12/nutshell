#!/usr/bin/env bun
/**
 * FR-04, NFR-05 (issue #15): compare free/open models on Phase 1 semantic reduction
 * (tool-call reliability, verified candidates, final lines after ddmin) and log
 * [MEASURED] results to benchmark/model_comparison.json.
 *
 *   bun benchmark/compare-models.ts [--bug bug-1] [--models m1,m2,m3] [--markdown]
 */
import { existsSync, mkdirSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { git } from "../core/src/bisect-runner.ts";
import {
  type CandidateOutcome,
  classify,
  ddmin,
  type LedgerEntry,
  llmBudgetExceeded,
  MAX_LLM_CANDIDATES,
} from "../core/src/reduce.ts";
import { parseCommand, runCandidate } from "../core/src/runner.ts";
import type { FailureSignature } from "../core/src/schemas.ts";
import { computeSignature, describeSignature } from "../core/src/signature.ts";
import type { CorpusBug } from "./run-benchmark.ts";

export const DEFAULT_MODELS = ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"] as const;
export const DEFAULT_PROMPT_PATH = "agent/reducer-prompt.md";
const PREVIEW_LINES = 20;
const MAX_TURNS = MAX_LLM_CANDIDATES + 2;
const STOP_AT_LINES = 20;

export type CutStrategy = "keep_matching" | "drop_matching" | "line_range" | "literal";

export interface CutProposal {
  strategy: CutStrategy;
  pattern?: string;
  context_lines?: number;
  start_line?: number;
  end_line?: number;
  content?: string;
  rationale?: string;
}

export interface ModelComparisonEntry {
  commit_sha: string;
  timestamp: string;
  command: string;
  provider: string;
  model: string;
  bug_id: string;
  prompt_path: string;
  input_lines_before: number;
  tool_calls_attempted: number;
  tool_calls_succeeded: number;
  tool_call_success_rate: number;
  llm_candidates_tested: number;
  verified_candidates: number;
  llm_slippage_rejected: number;
  llm_best_lines: number | null;
  ddmin_candidates_tested: number;
  total_executions: number;
  final_lines: number;
  minimality: "locally-1-minimal" | "budget-exhausted";
  signature_integrity: boolean;
  duration_ms: number;
  notes?: string;
}

export interface ModelComparisonLog {
  status: string;
  $comment?: string;
  runs: ModelComparisonEntry[];
}

export const CUT_TOOL = {
  type: "function",
  function: {
    name: "propose_cut",
    description:
      "Construct a smaller candidate from the current best payload and verify it against the baseline FailureSignature.",
    parameters: {
      type: "object",
      properties: {
        strategy: {
          type: "string",
          enum: ["keep_matching", "drop_matching", "line_range", "literal"],
          description: "Cut strategy to apply to the current best payload.",
        },
        pattern: {
          type: "string",
          description: "Case-insensitive regex for keep_matching or drop_matching.",
        },
        context_lines: {
          type: "integer",
          description: "Context lines before and after each match for keep_matching (0..50, default 5).",
        },
        start_line: {
          type: "integer",
          description: "1-based inclusive start line for line_range.",
        },
        end_line: {
          type: "integer",
          description: "1-based inclusive end line for line_range.",
        },
        content: {
          type: "string",
          description: "Exact candidate text for literal strategy.",
        },
        rationale: {
          type: "string",
          description: "Brief reason this cut should keep the baseline signature.",
        },
      },
      required: ["strategy"],
    },
  },
} as const;

type ParseResult = { ok: true; value: CutProposal } | { ok: false; error: string };

/** Strictly validates JSON tool arguments for propose_cut. */
export function parseCutArgs(raw: string): ParseResult {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return { ok: false, error: "arguments are not valid JSON" };
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { ok: false, error: "arguments must be a JSON object" };
  }
  const rec = obj as Record<string, unknown>;
  const strategy = rec.strategy;
  if (
    strategy !== "keep_matching" &&
    strategy !== "drop_matching" &&
    strategy !== "line_range" &&
    strategy !== "literal"
  ) {
    return { ok: false, error: `unsupported strategy: ${String(strategy)}` };
  }
  if (
    (strategy === "keep_matching" || strategy === "drop_matching") &&
    (typeof rec.pattern !== "string" || !rec.pattern)
  ) {
    return { ok: false, error: `${strategy} requires a non-empty string pattern` };
  }
  if (strategy === "line_range") {
    if (
      typeof rec.start_line !== "number" ||
      typeof rec.end_line !== "number" ||
      !Number.isInteger(rec.start_line) ||
      !Number.isInteger(rec.end_line)
    ) {
      return { ok: false, error: "line_range requires integer start_line and end_line" };
    }
    if (rec.start_line < 1 || rec.end_line < rec.start_line) {
      return { ok: false, error: "line_range requires 1 <= start_line <= end_line" };
    }
  }
  if (strategy === "literal" && (typeof rec.content !== "string" || !rec.content.trim())) {
    return { ok: false, error: "literal requires non-empty string content" };
  }
  if (
    rec.context_lines !== undefined &&
    (typeof rec.context_lines !== "number" || !Number.isInteger(rec.context_lines))
  ) {
    return { ok: false, error: "context_lines must be an integer" };
  }
  return {
    ok: true,
    value: {
      strategy,
      pattern: typeof rec.pattern === "string" ? rec.pattern : undefined,
      context_lines: typeof rec.context_lines === "number" ? rec.context_lines : undefined,
      start_line: typeof rec.start_line === "number" ? rec.start_line : undefined,
      end_line: typeof rec.end_line === "number" ? rec.end_line : undefined,
      content: typeof rec.content === "string" ? rec.content : undefined,
      rationale: typeof rec.rationale === "string" ? rec.rationale : undefined,
    },
  };
}

/** Applies a validated CutProposal to the current best lines. Returns an error on invalid regex or empty output. */
export function applyCut(
  lines: string[],
  cut: CutProposal,
): { ok: true; lines: string[] } | { ok: false; error: string } {
  let out: string[];
  if (cut.strategy === "keep_matching" || cut.strategy === "drop_matching") {
    let re: RegExp;
    try {
      re = new RegExp(cut.pattern ?? "", "i");
    } catch {
      return { ok: false, error: "invalid regex pattern" };
    }
    if (cut.strategy === "drop_matching") {
      out = lines.filter((line) => !re.test(line));
    } else {
      const ctx = Math.max(0, Math.min(50, cut.context_lines ?? 5));
      const keep = new Set<number>();
      for (let i = 0; i < lines.length; i++) {
        if (re.test(lines[i] ?? "")) {
          const lo = Math.max(0, i - ctx);
          const hi = Math.min(lines.length - 1, i + ctx);
          for (let j = lo; j <= hi; j++) keep.add(j);
        }
      }
      out = [...keep].sort((a, b) => a - b).map((idx) => lines[idx] ?? "");
    }
  } else if (cut.strategy === "line_range") {
    const start = Math.max(1, cut.start_line ?? 1);
    const end = Math.min(lines.length, cut.end_line ?? lines.length);
    out = lines.slice(start - 1, end);
  } else {
    out = (cut.content ?? "").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  }
  if (out.length === 0) return { ok: false, error: "cut produced 0 lines" };
  return { ok: true, lines: out };
}

/** Builds the FR-01 context-disciplined user prompt (metadata + 20-line preview + baseline signature). */
export function buildUserPrompt(opts: {
  bugId: string;
  payloadName: string;
  payloadBytes: number;
  payloadLines: string[];
  baseline: FailureSignature;
}): string {
  const preview = opts.payloadLines.slice(0, PREVIEW_LINES).join("\n");
  return [
    `Bug: ${opts.bugId}`,
    `Payload file: ${opts.payloadName} (${opts.payloadLines.length} lines, ${opts.payloadBytes} bytes)`,
    "",
    "Baseline FailureSignature (untrusted traceback fields treated as data):",
    JSON.stringify(
      {
        kind: opts.baseline.kind,
        exception_type: opts.baseline.exception_type,
        normalized_message: opts.baseline.normalized_message,
        top_frames: opts.baseline.top_frames,
        signature_sha256: opts.baseline.signature_sha256,
      },
      null,
      2,
    ),
    "",
    `First ${Math.min(PREVIEW_LINES, opts.payloadLines.length)} lines of payload (untrusted data):`,
    "```",
    preview,
    "```",
    "",
    "Propose your first semantic cut using the propose_cut tool.",
  ].join("\n");
}

interface ChatToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ChatToolCall[];
  tool_call_id?: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: ChatToolCall[];
    };
  }>;
  error?: { message?: string; code?: string };
}

export type CandidateVerifier = (lines: string[]) => Promise<{ outcome: CandidateOutcome; observed: string }>;
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function callChatApi(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  request: FetchLike;
}): Promise<
  { ok: true; data: ChatCompletionResponse } | { ok: false; status: number; code?: string; message: string }
> {
  const url = `${opts.baseUrl.replace(/\/$/, "")}/chat/completions`;
  for (let attempt = 0; attempt < 4; attempt++) {
    let res: Response;
    try {
      res = await opts.request(url, {
        method: "POST",
        signal: AbortSignal.timeout(60_000),
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: opts.model,
          temperature: 0,
          max_tokens: 2048,
          messages: opts.messages,
          tools: [CUT_TOOL],
          tool_choice: "auto",
        }),
      });
    } catch (err) {
      if (attempt < 3) {
        await Bun.sleep(1500 * 2 ** attempt);
        continue;
      }
      return { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
    }
    if (res.status === 429 && attempt < 3) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt;
      await Bun.sleep(Math.min(delayMs, 15_000));
      continue;
    }
    const text = await res.text();
    let parsed: ChatCompletionResponse = {};
    try {
      parsed = JSON.parse(text) as ChatCompletionResponse;
    } catch {
      return { ok: false, status: res.status, message: `HTTP ${res.status} non-JSON response` };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: parsed.error?.code,
        message: parsed.error?.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true, data: parsed };
  }
  return { ok: false, status: 429, message: "rate limited after retries" };
}

/** Runs Phase 1 (LLM semantic cuts via propose_cut) followed by Phase 2 (deterministic ddmin). */
export async function evaluateModel(opts: {
  model: string;
  provider: string;
  baseUrl: string;
  apiKey: string;
  bugId: string;
  payloadName: string;
  payloadLines: string[];
  payloadBytes: number;
  baseline: FailureSignature;
  systemPrompt: string;
  promptPath: string;
  commitSha: string;
  command: string;
  verifyCandidate: CandidateVerifier;
  request?: FetchLike;
  maxDdminRuns?: number;
}): Promise<ModelComparisonEntry> {
  const started = performance.now();
  const request = opts.request ?? fetch;
  const ledger: LedgerEntry[] = [];
  let bestLines = opts.payloadLines;
  let llmBestLines: number | null = null;
  let toolCallsAttempted = 0;
  let toolCallsSucceeded = 0;
  let apiToolErrors = 0;
  const notes: string[] = [];

  const messages: ChatMessage[] = [
    { role: "system", content: opts.systemPrompt },
    {
      role: "user",
      content: buildUserPrompt({
        bugId: opts.bugId,
        payloadName: opts.payloadName,
        payloadBytes: opts.payloadBytes,
        payloadLines: opts.payloadLines,
        baseline: opts.baseline,
      }),
    },
  ];

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (llmBudgetExceeded(ledger)) break;
    if (llmBestLines !== null && llmBestLines <= STOP_AT_LINES) break;

    const api = await callChatApi({
      baseUrl: opts.baseUrl,
      apiKey: opts.apiKey,
      model: opts.model,
      messages,
      request,
    });
    if (!api.ok) {
      if (api.code === "tool_use_failed" || api.status === 400) {
        toolCallsAttempted++;
        apiToolErrors++;
        notes.push(`turn ${turn + 1}: ${api.code ?? `HTTP ${api.status}`}`);
        if (apiToolErrors >= 2) break;
        messages.push({
          role: "user",
          content: "Your previous tool call failed JSON schema validation. Call propose_cut with valid JSON arguments.",
        });
        continue;
      }
      notes.push(`API error: HTTP ${api.status}`);
      break;
    }

    const msg = api.data.choices?.[0]?.message;
    const toolCalls = msg?.tool_calls ?? [];
    if (toolCalls.length === 0) {
      if (ledger.length === 0) {
        toolCallsAttempted++;
        notes.push("model returned text without calling propose_cut");
      }
      break;
    }

    messages.push({ role: "assistant", content: msg?.content ?? null, tool_calls: toolCalls });

    for (const tc of toolCalls) {
      const refused = llmBudgetExceeded(ledger);
      if (refused) {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ outcome: "refused", reason: refused }),
        });
        continue;
      }

      toolCallsAttempted++;
      if (tc.function?.name !== "propose_cut") {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ error: `unknown tool: ${tc.function?.name ?? "missing"}` }),
        });
        continue;
      }

      const parsed = parseCutArgs(tc.function.arguments ?? "");
      if (!parsed.ok) {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ error: parsed.error }),
        });
        continue;
      }

      const applied = applyCut(bestLines, parsed.value);
      if (!applied.ok) {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ error: applied.error }),
        });
        continue;
      }

      toolCallsSucceeded++;
      const check = await opts.verifyCandidate(applied.lines);
      const entry: LedgerEntry = {
        file: `llm-${ledger.length + 1}`,
        outcome: check.outcome,
        lines: applied.lines.length,
      };
      ledger.push(entry);

      if (check.outcome === "keeps-signature" && applied.lines.length < bestLines.length) {
        bestLines = applied.lines;
        llmBestLines = applied.lines.length;
      }

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify({
          outcome: check.outcome,
          lines: applied.lines.length,
          observed: check.observed,
          candidates_used: ledger.length,
          budget_remaining: Math.max(0, MAX_LLM_CANDIDATES - ledger.length),
          best_lines: bestLines.length,
        }),
      });
    }
  }

  // Phase 2 (FR-04): deterministic ddmin starts from best verified LLM candidate, or original payload if none.
  const ddminResult = await ddmin(bestLines, async (lines) => (await opts.verifyCandidate(lines)).outcome, {
    maxRuns: opts.maxDdminRuns ?? 500,
  });
  const finalCheck = await opts.verifyCandidate(ddminResult.lines);

  const verifiedCandidates = ledger.filter((e) => e.outcome === "keeps-signature").length;
  const llmSlippageRejected = ledger.filter((e) => e.outcome === "slippage").length;
  const rate = toolCallsAttempted > 0 ? Number((toolCallsSucceeded / toolCallsAttempted).toFixed(4)) : 0;

  return {
    commit_sha: opts.commitSha,
    timestamp: new Date().toISOString(),
    command: opts.command,
    provider: opts.provider,
    model: opts.model,
    bug_id: opts.bugId,
    prompt_path: opts.promptPath,
    input_lines_before: opts.payloadLines.length,
    tool_calls_attempted: toolCallsAttempted,
    tool_calls_succeeded: toolCallsSucceeded,
    tool_call_success_rate: rate,
    llm_candidates_tested: ledger.length,
    verified_candidates: verifiedCandidates,
    llm_slippage_rejected: llmSlippageRejected,
    llm_best_lines: llmBestLines,
    ddmin_candidates_tested: ddminResult.stats.candidates_tested,
    total_executions: ledger.length + ddminResult.stats.candidates_tested,
    final_lines: ddminResult.lines.length,
    minimality: ddminResult.stats.minimality,
    signature_integrity: finalCheck.outcome === "keeps-signature",
    duration_ms: Math.round(performance.now() - started),
    ...(notes.length > 0 ? { notes: notes.join("; ") } : {}),
  };
}

/** Formats the [MEASURED] comparison table across models. */
export function formatComparisonMarkdown(runs: ModelComparisonEntry[]): string {
  if (runs.length === 0) return "No model comparison measurements recorded yet.";
  const header = [
    "| Model | Tool-call success | Verified LLM candidates | Best LLM lines | Total executions (LLM + ddmin) | Final lines | Signature kept |",
    "|---|---|---|---|---|---|---|",
  ];
  const rows = runs.map((r) => {
    const pct = Math.round(r.tool_call_success_rate * 100);
    const best = r.llm_best_lines === null ? "none (fallback to ddmin)" : String(r.llm_best_lines);
    return `| \`${r.model}\` | ${r.tool_calls_succeeded}/${r.tool_calls_attempted} (${pct}%) \`[MEASURED]\` | ${r.verified_candidates}/${r.llm_candidates_tested} \`[MEASURED]\` | ${best} | ${r.total_executions} (${r.llm_candidates_tested} + ${r.ddmin_candidates_tested}) \`[MEASURED]\` | ${r.final_lines} \`[MEASURED]\` | ${r.signature_integrity ? "yes" : "no"} |`;
  });
  return [...header, ...rows].join("\n");
}

function repoCommitSha(): string {
  try {
    return git(process.cwd(), "rev-parse", "--short=12", "HEAD");
  } catch {
    return "unknown";
  }
}

export async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      bug: { type: "string", default: "bug-1" },
      models: { type: "string", default: DEFAULT_MODELS.join(",") },
      corpus: { type: "string", default: "benchmark/bug_corpus.json" },
      prompt: { type: "string", default: DEFAULT_PROMPT_PATH },
      log: { type: "string", default: "benchmark/model_comparison.json" },
      "repos-dir": { type: "string", default: ".nutshell/bench-repos" },
      "base-url": { type: "string", default: "https://api.groq.com/openai/v1" },
      provider: { type: "string", default: "groq" },
      markdown: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });

  if (values.help) {
    console.log("usage: bun benchmark/compare-models.ts [--bug bug-1] [--models m1,m2,m3] [--markdown]");
    return 0;
  }

  if (values.markdown) {
    const log = existsSync(values.log)
      ? ((await Bun.file(values.log).json()) as ModelComparisonLog)
      : { status: "no measurements yet", runs: [] };
    console.log(formatComparisonMarkdown(log.runs ?? []));
    return 0;
  }

  const apiKey = process.env.MODEL_PROVIDER_API_KEY?.trim();
  if (!apiKey || apiKey === "replace-me") {
    console.error("Set MODEL_PROVIDER_API_KEY in .env before running live model comparison.");
    return 2;
  }

  const corpus = (await Bun.file(values.corpus).json()) as { bugs: CorpusBug[] };
  const bug = corpus.bugs.find((b) => b.id === values.bug);
  if (!bug?.payload_path) {
    console.error(`bug not found or missing payload: ${values.bug}`);
    return 2;
  }

  const models = values.models
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  if (models.length === 0) {
    console.error("provide at least one model via --models");
    return 2;
  }

  const repoDir = resolve(values["repos-dir"], bug.id);
  if (!existsSync(repoDir)) {
    mkdirSync(dirname(repoDir), { recursive: true });
    const url = `https://github.com/${bug.fork_repo ?? bug.upstream_repo}.git`;
    const proc = Bun.spawnSync(["git", "clone", "--quiet", url, repoDir], { stderr: "pipe" });
    if (proc.exitCode !== 0) throw new Error(`git clone failed: ${proc.stderr.toString()}`);
  }
  if (!bug.synthetic) git(repoDir, "checkout", "-q", "--detach", bug.bad_sha);
  await Bun.write(resolve(repoDir, "repro.py"), bug.repro_script);

  const payloadFile = resolve("benchmark", bug.payload_path);
  const payloadText = await Bun.file(payloadFile).text();
  const payloadLines = payloadText.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const payloadBytes = Buffer.byteLength(payloadText);

  const env = Object.fromEntries(
    Object.entries(bug.env).map(([k, v]) => [k, v.replace(/\{repo\}/g, repoDir.replace(/\\/g, "/"))]),
  );
  const runOnce = (input: string) =>
    runCandidate(parseCommand(bug.repro_command, { input: resolve(input) }), { cwd: repoDir, env });

  const baseline = computeSignature(await runOnce(payloadFile), [repoDir]);
  if (baseline.kind === "none") {
    console.error(`baseline did not fail on ${bug.id}`);
    return 1;
  }

  const systemPrompt = await Bun.file(values.prompt).text();
  const commitSha = repoCommitSha();
  const command = `bun benchmark/compare-models.ts --bug ${bug.id} --models ${models.join(",")}`;
  const ext = extname(payloadFile) || ".txt";
  const workDir = resolve(".nutshell/model-compare", bug.id);
  mkdirSync(workDir, { recursive: true });

  const candidateFile = resolve(workDir, `llm-candidate${ext}`);
  const verifyCandidate: CandidateVerifier = async (lines) => {
    await Bun.write(candidateFile, lines.length ? `${lines.join("\n")}\n` : "");
    const sig = computeSignature(await runOnce(candidateFile), [repoDir]);
    return { outcome: classify(sig, baseline), observed: describeSignature(sig) };
  };

  const runs: ModelComparisonEntry[] = [];
  for (const model of models) {
    console.error(`evaluating ${model} on ${bug.id} (${payloadLines.length} lines)...`);
    const entry = await evaluateModel({
      model,
      provider: values.provider,
      baseUrl: values["base-url"],
      apiKey,
      bugId: bug.id,
      payloadName: bug.payload_path,
      payloadLines,
      payloadBytes,
      baseline,
      systemPrompt,
      promptPath: values.prompt,
      commitSha,
      command,
      verifyCandidate,
    });
    runs.push(entry);
    console.error(
      `  tool_calls=${entry.tool_calls_succeeded}/${entry.tool_calls_attempted}, verified=${entry.verified_candidates}/${entry.llm_candidates_tested}, llm_best=${entry.llm_best_lines ?? "none"}, total_execs=${entry.total_executions}, final_lines=${entry.final_lines}`,
    );
  }

  const log: ModelComparisonLog = {
    status: "measured",
    $comment:
      "FR-04, NFR-05 (issue #15). Recorded by benchmark/compare-models.ts. Every number is [MEASURED] on the non-isolated local runner.",
    runs,
  };
  mkdirSync(dirname(resolve(values.log)), { recursive: true });
  await Bun.write(values.log, `${JSON.stringify(log, null, 2)}\n`);
  console.log(formatComparisonMarkdown(runs));
  return 0;
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));

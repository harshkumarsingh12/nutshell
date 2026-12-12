import type { Bisect, FailureSignature, Intake, Reduction, Verdict } from "./schemas.ts";

export interface BriefInputs {
  intake: Intake;
  signature: FailureSignature;
  reduction: Reduction;
  reproducer: string;
  bisect: Bisect;
  verdict: Verdict;
  /** One line a maintainer can paste to see the failure, e.g. `python repro.py minimal_repro.txt`. */
  verifyCommand: string;
  /** 2-3 sentences from the LLM. The only free text; it may not introduce numbers (I1). */
  summary: string;
}

/** Reproducer lines shown inline; the hash always covers the full file. */
export const MAX_REPRO_LINES = 25;

const short = (sha: string | null) => (sha ? sha.slice(0, 12) : "none");
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const numbersIn = (s: string) => s.match(/(?<![\w.])\d+(?:\.\d+)?(?:e-?\d+)?(?![\w])/g) ?? [];

function whatFails(s: FailureSignature): string[] {
  if (s.kind !== "exception")
    return [`Failure kind \`${s.kind}\`${s.exit_code !== null ? `, exit ${s.exit_code}` : ""}.`];
  return [
    `\`${s.exception_type}${s.normalized_message ? `: ${s.normalized_message}` : ""}\``,
    "",
    s.top_frames.length ? `Library call path (innermost last): ${s.top_frames.map((f) => `\`${f}\``).join(" → ")}` : "",
    `Signature: \`${s.signature_sha256}\` (normalizer v${s.normalizer_version})`,
  ];
}

function whereItStarted(b: Bisect): string[] {
  const audit = `Bisected \`${short(b.good_sha)}\` (good) .. \`${short(b.bad_sha)}\` (bad): ${b.counts.good} good, ${b.counts.bad} bad, ${b.counts.skip} skipped (different failure or setup error).`;
  if (b.status === "FOUND") return [`First bad commit: \`${b.culprit_sha}\``, "", audit];
  if (b.status === "INCONCLUSIVE_SKIPPED")
    return ["Not pinned to one commit: skipped commits hide the culprit. The range is in `bisect.json`.", "", audit];
  return ["Not bisected (the good or bad endpoint did not behave as expected).", "", audit];
}

function howSure(v: Verdict): string[] {
  const head = `**${v.status}**`;
  if (v.status === "DETERMINISTIC_PROVEN" && v.culprit_trials && v.parent_trials && v.fisher_p) {
    return [
      `${head}: fails ${v.culprit_trials.exact_failures}/${v.culprit_trials.runs} at the culprit with the exact signature and passes ${v.parent_trials.runs - v.parent_trials.exact_failures}/${v.parent_trials.runs} at its parent. Fisher exact p = ${v.fisher_p.value.toExponential(3)} (${v.fisher_p.sided}-sided).`,
    ];
  }
  if (v.interval) {
    const t = v.culprit_trials;
    const counts = t ? `${t.exact_failures}/${t.runs} exact-signature failures. ` : "";
    const bound =
      v.interval.method === "wilson"
        ? `${v.interval.level * 100}% Wilson interval for the failure rate: ${pct(v.interval.lower)} to ${pct(v.interval.upper)}.`
        : `Failure rate at most ${pct(v.interval.upper)} (${v.interval.level * 100}% ${v.interval.method === "exact-one-sided" ? "exact one-sided" : "Rule of Three"} bound).`;
    return [`${head}: ${counts}${bound}`];
  }
  return [`${head}.`];
}

/**
 * FR-07: render the 4-block Maintainer Brief. Every number is copied from the JSON inputs; the LLM summary may not
 * add numbers of its own (throws). Includes the reproducer sha256 that guard checks before posting (FR-08).
 */
export function renderBrief(inputs: BriefInputs): string {
  const { intake, signature, reduction, reproducer, bisect, verdict } = inputs;
  const reproLines = reproducer.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const shown = reproLines.slice(0, MAX_REPRO_LINES);
  const minimality = reduction.minimality === "locally-1-minimal" ? "locally 1-minimal" : "reduction budget exhausted";

  const body = [
    "### What fails",
    ...whatFails(signature),
    "",
    `### Minimal repro (${reduction.input_lines_before} → ${reduction.input_lines_after} lines, ${minimality})`,
    "```text",
    ...shown,
    "```",
    ...(reproLines.length > shown.length ? [`_(first ${shown.length} of ${reproLines.length} lines shown)_`] : []),
    `Verify: \`${inputs.verifyCommand}\``,
    `Reproducer sha256: \`${reduction.reproducer_sha256}\``,
    "",
    "### Where it started",
    ...whereItStarted(bisect),
    "",
    "### How sure",
    ...howSure(verdict),
    "",
    "---",
    `<sub>Nutshell forensics for ${intake.repo}#${intake.issue_number} at \`${short(intake.head_sha)}\`. ${reduction.candidates_tested} candidates tested, ${reduction.rejected_for_slippage} rejected for slippage, ${reduction.llm_candidates_tested} proposed by the model. Every number above is computed by code. No patch is proposed.</sub>`,
  ];

  const summary = inputs.summary.trim();
  const known = new Set(numbersIn(body.join("\n")));
  const invented = numbersIn(summary).filter((n) => !known.has(n));
  if (invented.length) throw new Error(`summary contains numbers not computed by code: ${invented.join(", ")}`);

  return `${[`> ${summary.replace(/\n+/g, " ")}`, "", ...body].join("\n").replace(/\n{3,}/g, "\n\n")}\n`;
}

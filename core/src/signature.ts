import type { RunResult } from "./runner.ts";
import type { FailureSignature } from "./schemas.ts";

/** Bump when normalization rules change; signatures from different versions never compare equal. */
export const NORMALIZER_VERSION = "1";

const MAX_MESSAGE = 500;

/**
 * FR-02: normalize an exception message so that the same failure hashes the same across runs, machines and
 * reduction steps. Strips hex addresses, absolute paths, timestamps, temp-dir names and integers (line numbers,
 * offsets and counts change as the input shrinks).
 */
export function normalizeMessage(msg: string): string {
  return msg
    .replace(/0x[0-9a-fA-F]+/g, "<ADDR>")
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g, "<TS>")
    .replace(/(?:[A-Za-z]:)?[\\/]+(?:[^\s'"\\/:]+[\\/]+)+[^\s'"\\/:]*/g, "<PATH>")
    .replace(/\btmp[A-Za-z0-9_]{4,}\b/g, "<TMP>")
    .replace(/\d+/g, "<N>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_MESSAGE);
}

interface Frame {
  file: string;
  func: string;
}

interface ParsedTraceback {
  frames: Frame[];
  exceptionType: string;
  message: string;
}

/** Parse the last (final) Python traceback in stderr. Returns null when there is none. */
export function parseTraceback(stderr: string): ParsedTraceback | null {
  const lines = stderr.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findLastIndex((l) => l.startsWith("Traceback (most recent call last):"));
  if (start < 0) return null;
  const frames: Frame[] = [];
  let i = start + 1;
  for (; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const m = line.match(/^\s+File "(.+)", line \d+, in (.+)$/);
    if (m) frames.push({ file: m[1] as string, func: (m[2] as string).trim() });
    else if (!/^\s/.test(line) && line.trim()) break; // first unindented line ends the frame list
  }
  const excLine = lines[i] ?? "";
  const m = excLine.match(/^([A-Za-z_][\w.]*)(?::\s?(.*))?$/);
  if (!m) return null;
  // Python can continue the message on following unindented lines (rare); keep only the first line.
  return { frames, exceptionType: (m[1] as string).split(".").pop() as string, message: m[2] ?? "" };
}

const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");

/** `module:function` for frames under a library root, innermost last. */
function libraryFrames(frames: Frame[], libraryRoots: string[]): string[] {
  const roots = libraryRoots.map(norm);
  const out: string[] = [];
  for (const f of frames) {
    const file = norm(f.file);
    const root = roots.find((r) => file.toLowerCase().startsWith(`${r.toLowerCase()}/`));
    if (roots.length && !root) continue;
    const rel = root ? file.slice(root.length + 1) : (file.split("/").pop() ?? file);
    const mod = rel
      .replace(/\.py$/, "")
      .replace(/\/__init__$/, "")
      .replace(/^(src|lib)\//, "")
      .replace(/\//g, ".");
    out.push(`${mod}:${f.func}`);
  }
  return out.slice(-3);
}

function hash(fields: Omit<FailureSignature, "signature_sha256" | "normalizer_version">): string {
  const canonical = JSON.stringify([
    fields.kind,
    fields.exception_type,
    fields.normalized_message,
    fields.top_frames,
    fields.exit_code,
  ]);
  return new Bun.CryptoHasher("sha256").update(canonical).digest("hex");
}

/**
 * FR-02: turn a raw run into a FailureSignature. Keeps exception type, normalized message and the top-3 frames
 * inside `libraryRoots` (all frames if no roots are given).
 */
export function computeSignature(run: RunResult, libraryRoots: string[] = []): FailureSignature {
  let fields: Omit<FailureSignature, "signature_sha256" | "normalizer_version">;
  if (run.timedOut) {
    fields = { kind: "timeout", exception_type: null, normalized_message: "", top_frames: [], exit_code: null };
  } else if (run.exitCode === 0) {
    fields = { kind: "none", exception_type: null, normalized_message: "", top_frames: [], exit_code: 0 };
  } else {
    const tb = parseTraceback(run.stderr);
    if (tb) {
      fields = {
        kind: "exception",
        exception_type: tb.exceptionType,
        normalized_message: normalizeMessage(tb.message),
        top_frames: libraryFrames(tb.frames, libraryRoots),
        exit_code: run.exitCode,
      };
    } else if (run.exitCode === null) {
      fields = {
        kind: "signal",
        exception_type: null,
        normalized_message: run.signal ?? "",
        top_frames: [],
        exit_code: null,
      };
    } else {
      const last = run.stderr.trim().split(/\r?\n/).pop() ?? "";
      fields = {
        kind: "exit_code",
        exception_type: null,
        normalized_message: normalizeMessage(last),
        top_frames: [],
        exit_code: run.exitCode,
      };
    }
  }
  return { ...fields, signature_sha256: hash(fields), normalizer_version: NORMALIZER_VERSION };
}

/** FR-03: same failure iff hashes and normalizer versions match. A clean exit is never "the same failure". */
export function sameFailure(a: FailureSignature, b: FailureSignature): boolean {
  return (
    a.kind !== "none" && a.normalizer_version === b.normalizer_version && a.signature_sha256 === b.signature_sha256
  );
}

/** One-line human description, e.g. `KeyError: '<N>' at parser:parse_block`. */
export function describeSignature(s: FailureSignature): string {
  if (s.kind === "exception") {
    const where = s.top_frames.length ? ` at ${s.top_frames[s.top_frames.length - 1]}` : "";
    return `${s.exception_type}${s.normalized_message ? `: ${s.normalized_message}` : ""}${where}`;
  }
  if (s.kind === "none") return "exit 0 (no failure)";
  if (s.kind === "timeout") return "timeout";
  if (s.kind === "signal") return `killed by ${s.normalized_message}`;
  return `exit ${s.exit_code}${s.normalized_message ? `: ${s.normalized_message}` : ""}`;
}

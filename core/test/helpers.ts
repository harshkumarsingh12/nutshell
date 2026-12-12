import type { RunResult } from "../src/runner.ts";

export function run(partial: Partial<RunResult>): RunResult {
  return { exitCode: 1, signal: null, timedOut: false, stdout: "", stderr: "", durationMs: 1, ...partial };
}

export function traceback(root: string, message: string, exc = "KeyError", line = 42): string {
  return [
    "Traceback (most recent call last):",
    `  File "/home/u/repro/repro.py", line 3, in <module>`,
    "    lib.load(data)",
    `  File "${root}/examplelib/__init__.py", line ${line}, in load`,
    "    return parse(text)",
    `  File "${root}/examplelib/parser.py", line ${line + 100}, in parse`,
    "    return parse_block(b)",
    `  File "${root}/examplelib/parser.py", line ${line + 200}, in parse_block`,
    "    ~~~~^^^",
    `${exc}: ${message}`,
    "",
  ].join("\n");
}

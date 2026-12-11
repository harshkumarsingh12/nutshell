#!/usr/bin/env bun
/** `bun core/src/cli.ts <command>`: the only entry point the skills call inside the sandbox. */

const commands = {
  signature: "FR-02  run the payload at HEAD, write baseline_signature.json (or CANNOT_REPRODUCE)",
  reduce: "FR-04  verify LLM candidates then ddmin; write minimal_repro.* and reduction.json",
  bisect: "FR-05  tri-state git bisect between good and bad; write bisect.json",
  flake: "FR-06  run N trials on culprit and parent; write verdict.json",
  brief: "FR-07  render brief.md from the JSON artifacts",
} as const;

type Command = keyof typeof commands;

export function usage(): string {
  const rows = Object.entries(commands).map(([name, text]) => `  ${name.padEnd(10)} ${text}`);
  return [
    "nutshell: put the bug in a nutshell, then prove it",
    "",
    "usage: bun core/src/cli.ts <command> [options]",
    "",
    "commands:",
    ...rows,
    "",
  ].join("\n");
}

export async function main(argv: string[]): Promise<number> {
  const [cmd] = argv;
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(usage());
    return 0;
  }
  if (!(cmd in commands)) {
    console.error(`unknown command: ${cmd}\n\n${usage()}`);
    return 64;
  }
  const fr = commands[cmd as Command].slice(0, 5);
  console.error(`not implemented: ${fr} (${cmd})`);
  return 2;
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));

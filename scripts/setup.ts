#!/usr/bin/env bun
/** One-time setup for a fresh clone: `bun scripts/setup.ts`. */

function run(cmd: string[]) {
  console.log(`$ ${cmd.join(" ")}`);
  const res = Bun.spawnSync(cmd, { stdout: "inherit", stderr: "inherit" });
  if (res.exitCode !== 0) process.exit(res.exitCode ?? 1);
}

run(["git", "config", "core.hooksPath", ".githooks"]);
run([process.execPath, "install", "--frozen-lockfile"]);
console.log("\nReady. Hooks: .githooks (commit-msg rejects AI co-author trailers). Next: cp .env.example .env");

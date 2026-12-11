#!/usr/bin/env bun
/**
 * NFR-06: reject AI co-author trailers and "generated with" signatures.
 * Used by .githooks/commit-msg (with a message file) and CI (with a git range).
 *
 *   bun scripts/check-commit-msg.ts --file .git/COMMIT_EDITMSG
 *   bun scripts/check-commit-msg.ts --range origin/main..HEAD
 */

export const FORBIDDEN = [
  /co-authored-by:.*(claude|anthropic|copilot|openai|chatgpt|gpt|gemini|codex|cursor|devin|\[bot\]|noreply@anthropic)/i,
  /generated with|🤖/i,
];

/** Returns the offending lines, ignoring git comment lines. */
export function violations(message: string): string[] {
  return message
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("#"))
    .filter((line) => FORBIDDEN.some((re) => re.test(line)));
}

async function messagesInRange(range: string): Promise<{ sha: string; body: string }[]> {
  const proc = Bun.spawnSync(["git", "log", "--format=%H%x00%B%x1e", range]);
  if (proc.exitCode !== 0) throw new Error(`git log ${range} failed: ${proc.stderr.toString()}`);
  return proc.stdout
    .toString()
    .split("\x1e")
    .map((rec) => rec.trim())
    .filter(Boolean)
    .map((rec) => {
      const [sha = "", body = ""] = rec.split("\x00");
      return { sha, body };
    });
}

if (import.meta.main) {
  const [flag, value] = Bun.argv.slice(2);
  const commits =
    flag === "--file" && value
      ? [{ sha: "(new commit)", body: await Bun.file(value).text() }]
      : flag === "--range" && value
        ? await messagesInRange(value)
        : null;
  if (!commits) {
    console.error("usage: check-commit-msg.ts --file <path> | --range <a..b>");
    process.exit(64);
  }
  let bad = 0;
  for (const { sha, body } of commits) {
    for (const line of violations(body)) {
      console.error(`${sha.slice(0, 12)}: forbidden attribution: ${line.trim()}`);
      bad++;
    }
  }
  if (bad) {
    console.error(
      "\nNo AI co-author trailers or 'generated with' lines (NFR-06, CONTRIBUTING.md). Remove them and retry.",
    );
    process.exit(1);
  }
  console.log(`check-commit-msg: ${commits.length} message(s) clean`);
}

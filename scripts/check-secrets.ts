#!/usr/bin/env bun
/**
 * NFR-02 fallback secret scan over tracked files, for local use before a push.
 * CI runs gitleaks (secrets.yml); this catches the obvious cases without installing anything.
 *
 *   bun scripts/check-secrets.ts
 */

export const PATTERNS: [string, RegExp][] = [
  ["GitHub token", /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b/],
  ["GitHub fine-grained PAT", /\bgithub_pat_[A-Za-z0-9_]{60,}\b/],
  ["OpenAI-style key", /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ["Groq key", /\bgsk_[A-Za-z0-9]{40,}\b/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Daytona key", /\bdtn_[A-Za-z0-9]{32,}\b/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

export function scan(text: string): string[] {
  return PATTERNS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

if (import.meta.main) {
  const files = Bun.spawnSync(["git", "ls-files", "-z"]).stdout.toString().split("\0").filter(Boolean);
  let hits = 0;
  for (const f of files) {
    if (f === "scripts/check-secrets.ts" || f === "bun.lock") continue;
    const found = scan(await Bun.file(f).text());
    for (const name of found) {
      console.error(`${f}: possible ${name}`);
      hits++;
    }
  }
  if (hits) process.exit(1);
  console.log(`check-secrets: ${files.length} tracked files clean`);
}

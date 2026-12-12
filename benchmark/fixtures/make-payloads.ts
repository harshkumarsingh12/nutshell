// `bun benchmark/fixtures/make-payloads.ts` rebuilds the demo payloads: realistic large documents with the real bug's trigger buried inside.
const words = "parser token stream render extension heading anchor table option value config build release".split(" ");
const sentence = (i: number) =>
  `${Array.from({ length: 12 }, (_, j) => words[(i * 7 + j * 3) % words.length]).join(" ")}.`;

// Python-Markdown #1712: a heading with a valueless data-toc-label, inside a ~2,400-line doc.
const md: string[] = ["# Project handbook", ""];
for (let s = 0; md.length < 2400; s++) {
  md.push(s === 60 ? "## Install guide {: data-toc-label }" : `## Section ${s} {: #sec-${s} }`, "");
  for (let p = 0; p < 3; p++) md.push(sentence(s * 10 + p), sentence(s * 10 + p + 1), "");
  md.push(`- item ${s}a`, `- item ${s}b`, "", "```python", `print(${s})`, "```", "");
}
await Bun.write(`${import.meta.dir}/markdown-1712/payload.md`, `${md.join("\n")}\n`);

// tomlkit #571: the five-table trigger buried in a large pyproject-style file.
const t: string[] = ["[project]", 'name = "big-app"', 'version = "1.0.0"', ""];
const filler = (name: string, n: number) => {
  t.push(`[tool.${name}]`);
  for (let k = 0; k < n; k++) t.push(`option_${k} = "${words[k % words.length]}-${k}"`);
  t.push("");
};
for (let i = 0; i < 90; i++) filler(`pkg${i}`, 12);
t.push(
  "[tool.ruff]",
  "line-length = 100",
  "",
  "[tool.ruff.lint.a]",
  "x = 1",
  "",
  "[tool.ruff.lint]",
  'select = ["E"]',
  "",
  "[[tool.poetry.source]]",
  'name = "mirror"',
  "",
  "[tool.ruff.lint.b]",
  "y = 2",
  "",
);
for (let i = 90; i < 160; i++) filler(`pkg${i}`, 12);
await Bun.write(`${import.meta.dir}/tomlkit-571/payload.toml`, `${t.join("\n")}\n`);

// SYNTHETIC flaky fixture (bug-3): ~2,200 lines of log records with one race trigger buried inside.
const f: string[] = ["# SYNTHETIC event log fixture for flaky-synth (bug-3)"];
for (let i = 0; i < 2200; i++) {
  if (i === 1340) f.push("EVENT_RETRY_RACE: shard=7");
  else f.push(`event_${i}: status=ok worker=${i % 8} latency_ms=${(i * 13) % 97}`);
}
await Bun.write(`${import.meta.dir}/flaky-synth/payload.txt`, `${f.join("\n")}\n`);

// Textualize/rich #3947 (reserve-1, slippage-trap): [bold]...[/bold] wrapper around ~2,200 lines with a \u200d trigger.
// Dropping [bold] while keeping [/bold] raises MarkupError (slippage), not RuntimeError.
const r: string[] = ["[bold]"];
for (let i = 0; i < 2200; i++) {
  if (i === 1100) r.push("worker 1\u200d2 status=active");
  else r.push(`log_entry_${i}: service=api region=us-east ok=true`);
}
r.push("[/bold]");
await Bun.write(`${import.meta.dir}/rich-3947/payload.txt`, `${r.join("\n")}\n`);

console.log(`markdown ${md.length} lines, toml ${t.length} lines, flaky ${f.length} lines, rich ${r.length} lines`);

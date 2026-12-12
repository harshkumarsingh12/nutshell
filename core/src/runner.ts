/** NFR-01 defaults. */
export const RUN_TIMEOUT_MS = 15_000;
export const RUN_MEMORY_MB = 512;

/** NFR-02, threat model A2: the only parent variables a candidate inherits, so it never sees secrets loaded from .env. */
export const CANDIDATE_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TMPDIR",
  "TEMP",
  "TMP",
  "SYSTEMROOT",
  "WINDIR",
] as const;

function candidateEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of CANDIDATE_ENV_ALLOWLIST) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return { ...env, ...extra };
}

export interface RunResult {
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface RunOptions {
  cwd: string;
  timeoutMs?: number;
  memoryMb?: number;
  env?: Record<string, string>;
}

const isLinux = process.platform === "linux";

/**
 * Linux: `setsid` puts the candidate in its own process group so a timeout can kill every descendant;
 * `prlimit --as` (or `ulimit -v` when prlimit is missing) caps its address space.
 * Elsewhere (local dev on macOS/Windows) the command runs as is: no memory cap, tree-kill on timeout.
 */
export function wrapCommand(cmd: string[], memoryMb: number): string[] {
  if (!isLinux) return cmd;
  const bytes = memoryMb * 1024 * 1024;
  if (Bun.which("prlimit")) return ["setsid", "prlimit", `--as=${bytes}`, "--", ...cmd];
  return ["setsid", "sh", "-c", `ulimit -v ${memoryMb * 1024}; exec "$@"`, "sh", ...cmd];
}

function killTree(pid: number): void {
  if (process.platform === "win32") {
    Bun.spawnSync(["taskkill", "/T", "/F", "/PID", String(pid)]);
    return;
  }
  try {
    process.kill(isLinux ? -pid : pid, "SIGKILL"); // negative pid = the whole process group (setsid)
  } catch {
    // already gone
  }
}

/** NFR-01: run one candidate with a wall-clock timeout and a memory cap; on timeout kill the whole tree. */
export async function runCandidate(cmd: string[], opts: RunOptions): Promise<RunResult> {
  const timeoutMs = opts.timeoutMs ?? RUN_TIMEOUT_MS;
  const start = performance.now();
  const proc = Bun.spawn(wrapCommand(cmd, opts.memoryMb ?? RUN_MEMORY_MB), {
    cwd: opts.cwd,
    env: candidateEnv(opts.env),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killTree(proc.pid);
  }, timeoutMs);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  await proc.exited;
  clearTimeout(timer);
  return {
    exitCode: timedOut ? null : proc.exitCode,
    signal: timedOut ? "SIGKILL" : proc.signalCode == null ? null : String(proc.signalCode),
    timedOut,
    stdout,
    stderr,
    durationMs: Math.round(performance.now() - start),
  };
}

/**
 * Split a command line on spaces, honouring double quotes, and substitute `{input}`.
 * Deliberately no shell: no pipes, globs or variables.
 */
export function parseCommand(line: string, vars: Record<string, string> = {}): string[] {
  const parts = line.match(/"[^"]*"|\S+/g) ?? [];
  return parts.map((p) => p.replace(/^"(.*)"$/, "$1").replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m));
}

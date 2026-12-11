/** NFR-01 defaults. */
export const RUN_TIMEOUT_MS = 15_000;
export const RUN_MEMORY_MB = 512;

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

/**
 * NFR-01: run one candidate via `Bun.spawn` in its own process group, wrapped in `prlimit --as`
 * (or `ulimit -v`) for the memory cap. On timeout, kill the whole group and return `timedOut: true`.
 */
export async function runCandidate(_cmd: string[], _opts: RunOptions): Promise<RunResult> {
  throw new Error("not implemented: NFR-01");
}

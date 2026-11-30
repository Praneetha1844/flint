/** Shape of a benchmark report. The runner writes it; the app's Benchmarks screen reads it. */
/** noResult: the provider timed out or errored before the agent did anything. Not counted as a failure. */
export type TaskOutcome = { task: string; pass: boolean; noResult?: boolean; steps: number; tokens: number; costUsd: number; ms: number; error?: string };
export type BenchRun = {
  id: string;
  /** What the user sees, for example "Claude Code" or "Flint native · Anthropic · compaction on". */
  label: string;
  backend: string;
  model?: string;
  outcomes: TaskOutcome[];
};
export type BenchReport = { startedAt: number; finishedAt?: number; tasks: string[]; runs: BenchRun[] };

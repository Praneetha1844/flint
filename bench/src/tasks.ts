import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const TASKS_DIR = path.join(import.meta.dirname, "..", "tasks");

export type Task = { id: string; dir: string; prompt: string };

export function loadTasks(): Task[] {
  return readdirSync(TASKS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("_"))
    .map((e) => ({ id: e.name, dir: path.join(TASKS_DIR, e.name), prompt: readFileSync(path.join(TASKS_DIR, e.name, "prompt.txt"), "utf8").trim() }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** A fresh copy of the task's starting repository. The hidden verifier and solution stay outside it. */
export function prepareWorkspace(task: Task): string {
  const ws = mkdtempSync(path.join(tmpdir(), `flint-bench-${task.id}-`));
  cpSync(path.join(task.dir, "repo"), ws, { recursive: true });
  return ws;
}

export function applySolution(task: Task, ws: string): void {
  if (existsSync(path.join(task.dir, "solution"))) cpSync(path.join(task.dir, "solution"), ws, { recursive: true });
}

/** Runs the task's hidden verifier against a workspace. Passing means it exits 0. */
export function verify(task: Task, ws: string): { pass: boolean; output: string } {
  const r = spawnSync(process.execPath, [path.join(task.dir, "verify.mjs"), ws], { encoding: "utf8", timeout: 30_000, windowsHide: true });
  return { pass: r.status === 0, output: (r.stderr || r.stdout || "").trim().split("\n")[0] ?? "" };
}

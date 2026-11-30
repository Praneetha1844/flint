import { rmSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applySolution, loadTasks, prepareWorkspace, verify } from "./tasks";

const tasks = loadTasks();

describe("benchmark tasks", () => {
  it("has ten tasks, each with a prompt", () => {
    expect(tasks).toHaveLength(10);
    for (const t of tasks) expect(t.prompt.length).toBeGreaterThan(30);
  });

  // A task is only a fair test if doing nothing fails and the reference solution passes.
  describe.each(tasks)("$id", (task) => {
    it("fails on the untouched repository", () => {
      const ws = prepareWorkspace(task);
      try {
        expect(verify(task, ws).pass).toBe(false);
      } finally {
        rmSync(ws, { recursive: true, force: true });
      }
    });

    it("passes with the reference solution applied", () => {
      const ws = prepareWorkspace(task);
      try {
        applySolution(task, ws);
        const r = verify(task, ws);
        expect(r.output).toBe("");
        expect(r.pass).toBe(true);
      } finally {
        rmSync(ws, { recursive: true, force: true });
      }
    });
  });
});

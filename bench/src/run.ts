// Gives every chosen agent the same small coding tasks and lets hidden tests decide who passed.
// Usage: npm run bench -- --backends opencode,claude-code [--tasks clamp,slugify] [--opencode-model provider/model]
//                         [--compaction on|off (native only)] [--timeout-min 5] [--keep]
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApprovalBroker, BACKEND_LABEL, createBackend, type BackendChoice, type BenchReport, type BenchRun, type FlintEvent, type TaskOutcome } from "@flint/core";
import { loadTasks, prepareWorkspace, verify, type Task } from "./tasks";

const CHOICES = Object.keys(BACKEND_LABEL) as BackendChoice[];

function parseArgs(argv: string[]) {
  const get = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    backends: (get("backends") ?? "").split(",").filter(Boolean),
    tasks: (get("tasks") ?? "").split(",").filter(Boolean),
    opencodeModel: get("opencode-model"),
    nativeModel: get("native-model"),
    compaction: get("compaction"),
    timeoutMin: Number(get("timeout-min") ?? 5),
    keep: argv.includes("--keep"),
  };
}

async function runOne(choice: BackendChoice, task: Task, o: ReturnType<typeof parseArgs>): Promise<TaskOutcome> {
  const ws = prepareWorkspace(task);
  const backend = createBackend(choice, {
    opencodeModel: o.opencodeModel,
    nativeModel: o.nativeModel,
    compaction: o.compaction !== "off",
    apiKey: process.env[choice === "native-openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"],
  });
  const started = Date.now();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), o.timeoutMin * 60_000);
  let steps = 0;
  let tokens = 0;
  let costUsd = 0;
  let error: string | undefined;
  let providerError = false;
  let spoke = false;
  try {
    // "auto" so nothing waits for a human. The deny-list still applies in this mode.
    for await (const e of backend.run({ prompt: task.prompt, workspace: ws, mode: "auto", signal: abort.signal }, new ApprovalBroker()) as AsyncIterable<FlintEvent>) {
      if (e.type === "tool_call") steps++;
      else if (e.type === "text_delta") spoke = true;
      else if (e.type === "usage") (tokens += e.inputTokens + e.outputTokens), (costUsd += e.costUsd ?? 0);
      else if (e.type === "error") (error = e.message), (providerError = true);
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    clearTimeout(timer);
    await backend.dispose?.();
  }
  if (abort.signal.aborted) error = `timed out after ${o.timeoutMin} min`;
  const result = verify(task, ws);
  if (!result.pass && !error) error = result.output;
  // The agent never started: a stalled or failing provider says nothing about the agent, so it is not scored as a failure.
  const noResult = !result.pass && steps === 0 && !spoke && (providerError || abort.signal.aborted);
  if (!o.keep) rmSync(ws, { recursive: true, force: true });
  return { task: task.id, pass: result.pass, ...(noResult ? { noResult } : {}), steps, tokens, costUsd, ms: Date.now() - started, ...(error ? { error } : {}) };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const bad = o.backends.filter((b) => !CHOICES.includes(b as BackendChoice));
  if (!o.backends.length || bad.length) {
    console.error(`Choose agents with --backends, any of: ${CHOICES.join(", ")}${bad.length ? `\nUnknown: ${bad.join(", ")}` : ""}`);
    process.exit(2);
  }
  const all = loadTasks();
  const tasks = o.tasks.length ? all.filter((t) => o.tasks.includes(t.id)) : all;
  if (!tasks.length) {
    console.error(`No such task. Available: ${all.map((t) => t.id).join(", ")}`);
    process.exit(2);
  }
  if (o.backends.includes("claude-code")) console.log(`Note: Claude Code runs use your subscription. Expect roughly $0.15 to $0.40 per task, so ${tasks.length} tasks may cost about $${(tasks.length * 0.15).toFixed(2)} to $${(tasks.length * 0.4).toFixed(2)}.\n`);

  const dir = path.join(process.env.FLINT_DATA_DIR ?? path.join(os.homedir(), ".flint"), "bench");
  mkdirSync(dir, { recursive: true });
  const report: BenchReport = { startedAt: Date.now(), tasks: tasks.map((t) => t.id), runs: [] };
  const save = () => {
    writeFileSync(path.join(dir, "latest.json"), JSON.stringify(report, null, 2));
  };

  for (const choice of o.backends as BackendChoice[]) {
    const run: BenchRun = {
      id: choice + (choice.startsWith("native") && o.compaction ? `-compaction-${o.compaction}` : ""),
      label: BACKEND_LABEL[choice] + (choice.startsWith("native") && o.compaction ? ` · compaction ${o.compaction}` : ""),
      backend: choice,
      model: choice === "opencode" ? o.opencodeModel : choice.startsWith("native") ? o.nativeModel : undefined,
      outcomes: [],
    };
    report.runs.push(run);
    console.log(`== ${run.label}`);
    for (const task of tasks) {
      process.stdout.write(`  ${task.id.padEnd(20)} `);
      const out = await runOne(choice, task, o);
      run.outcomes.push(out);
      save(); // partial results survive an interrupted run
      console.log(`${out.pass ? "PASS" : out.noResult ? "NONE" : "FAIL"}  ${String(out.steps).padStart(2)} steps  ${String(out.tokens).padStart(7)} tokens  $${out.costUsd.toFixed(2)}  ${(out.ms / 1000).toFixed(1)}s${out.pass ? "" : "  " + (out.error ?? "").slice(0, 80)}`);
    }
    const passed = run.outcomes.filter((x) => x.pass).length;
    console.log(`  -> ${passed}/${run.outcomes.length} passed\n`);
  }
  report.finishedAt = Date.now();
  save();
  writeFileSync(path.join(dir, `report-${report.startedAt}.json`), JSON.stringify(report, null, 2));
  console.log(`Report saved to ${path.join(dir, "latest.json")}. Open Benchmarks in Flint to see it.`);
  process.exit(0);
}

void main();

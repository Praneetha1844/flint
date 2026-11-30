// Helpers shared by the hidden verifiers. A verifier gets the agent's workspace folder as argv[2],
// prints why it failed, and exits 1. The agent never sees these files: they live outside its copy.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ws = path.resolve(process.argv[2] ?? ".");
export const load = (rel) => import(pathToFileURL(path.join(ws, rel)).href + "?v=" + Date.now());
export const read = (rel) => readFileSync(path.join(ws, rel), "utf8");
export const listJs = (dir) => readdirSync(path.join(ws, dir)).filter((f) => f.endsWith(".js")).map((f) => path.join(dir, f));
export { assert, readdirSync, statSync };

export async function check(fn) {
  try {
    await fn();
    process.exit(0);
  } catch (e) {
    console.error(e?.message ?? e);
    process.exit(1);
  }
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { BenchReport } from "@flint/core";
import { guard, json } from "@/server/guard";
import { dataDir } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The most recent benchmark report, written by `npm run bench`. Null when none has run yet. */
export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const report = await readFile(path.join(dataDir(), "bench", "latest.json"), "utf8").then((s) => JSON.parse(s) as BenchReport, () => null);
  return json({ report });
}

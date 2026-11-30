import { stat } from "node:fs/promises";
import type { PermissionMode } from "@flint/core";
import { guard, json } from "@/server/guard";
import { createLive, listSessions, makeBackend, startRun, type BackendChoice } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHOICES: BackendChoice[] = ["claude-code", "opencode", "native-anthropic", "native-openai"];
const MODES: PermissionMode[] = ["ask", "auto-edit", "auto"];

export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  return json(await listSessions());
}

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as Record<string, string | undefined>;
  if (!b.choice || !CHOICES.includes(b.choice as BackendChoice)) return json({ error: "Choose an agent." }, 400);
  if (!b.mode || !MODES.includes(b.mode as PermissionMode)) return json({ error: "Unknown permission mode." }, 400);
  if (!b.prompt?.trim()) return json({ error: "Describe a task first." }, 400);
  if (!b.workspace || !(await stat(b.workspace).then((s) => s.isDirectory(), () => false))) return json({ error: "Pick a project folder that exists." }, 400);
  try {
    const backend = makeBackend(b.choice as BackendChoice, { opencodeModel: b.opencodeModel, nativeModel: b.nativeModel });
    const live = createLive({ choice: b.choice as BackendChoice, workspace: b.workspace, mode: b.mode as PermissionMode, backend });
    startRun(live, b.prompt);
    return json({ id: live.id });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
}

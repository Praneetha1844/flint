import type { PermissionMode } from "@flint/core";
import { guard, json } from "@/server/guard";
import { startRun, state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const live = state.sessions.get((await ctx.params).id);
  if (!live) return json({ error: "This session is not live. Start a new one to continue." }, 404);
  const b = (await req.json().catch(() => ({}))) as { prompt?: string; mode?: PermissionMode };
  if (!b.prompt?.trim()) return json({ error: "Write a message first." }, 400);
  if (b.mode && ["ask", "auto-edit", "auto"].includes(b.mode)) live.mode = b.mode;
  try {
    startRun(live, b.prompt);
    return json({ ok: true });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 409);
  }
}

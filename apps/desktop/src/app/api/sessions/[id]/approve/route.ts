import type { Decision } from "@flint/core";
import { guard, json } from "@/server/guard";
import { state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const live = state.sessions.get((await ctx.params).id);
  if (!live) return json({ error: "Session not found." }, 404);
  const b = (await req.json().catch(() => ({}))) as { id?: string; decision?: Decision };
  if (!b.id || !b.decision || !["once", "always", "deny"].includes(b.decision)) return json({ error: "Bad request." }, 400);
  return json({ ok: live.broker.resolve(b.id, b.decision) });
}

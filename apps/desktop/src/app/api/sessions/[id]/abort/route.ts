import { guard, json } from "@/server/guard";
import { state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const live = state.sessions.get((await ctx.params).id);
  if (!live) return json({ error: "Session not found." }, 404);
  live.abort?.abort();
  return json({ ok: true });
}

import { guard, json } from "@/server/guard";
import { loadLog } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    return json(await loadLog((await ctx.params).id));
  } catch {
    return json({ error: "No log for that session." }, 404);
  }
}

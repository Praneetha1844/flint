import { guard, json } from "@/server/guard";
import { state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Called by the desktop shell just before it exits, so agent processes this server started do not outlive it. */
export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const token = process.env.FLINT_INTERNAL_TOKEN;
  if (token && req.headers.get("x-flint-token") !== token) return json({ error: "Forbidden" }, 403);
  for (const live of state.sessions.values()) {
    live.abort?.abort();
    await live.backend.dispose?.().catch(() => {});
  }
  return json({ ok: true });
}

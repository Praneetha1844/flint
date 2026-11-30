import { workspaceChanges } from "@/server/changes";
import { guard, json } from "@/server/guard";
import { loadLog, state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Git changes in the session's own workspace. The folder comes from the session, never from the request. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const id = (await ctx.params).id;
  const workspace =
    state.sessions.get(id)?.workspace ??
    (await loadLog(id).then((ev) => ev.find((e) => e.type === "session_start"), () => undefined).then((e) => (e?.type === "session_start" ? e.workspace : undefined)));
  if (!workspace) return json({ error: "Session not found." }, 404);
  return json(await workspaceChanges(workspace));
}

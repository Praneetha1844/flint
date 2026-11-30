/**
 * The API runs commands on this machine, so a web page the user happens to visit must not be able to call it.
 * Requests must come from localhost with the same origin, and in the desktop app they must carry the
 * per-launch token cookie that only the app window has.
 */
export function guard(req: Request): Response | null {
  const host = req.headers.get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return new Response("Forbidden", { status: 403 }); // blocks DNS rebinding
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== host) return new Response("Forbidden", { status: 403 });
  const token = process.env.FLINT_INTERNAL_TOKEN;
  if (token && !(req.headers.get("cookie") ?? "").split(/;\s*/).includes(`flint_token=${token}`)) {
    return new Response("Forbidden", { status: 403 });
  }
  return null;
}

export const json = (data: unknown, status = 200) => Response.json(data, { status });

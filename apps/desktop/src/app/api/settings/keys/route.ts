import { guard, json } from "@/server/guard";
import { getKey, state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  return json({ anthropic: !!getKey("anthropic"), openai: !!getKey("openai") });
}

/**
 * Receives an API key into memory. In the desktop app only the main process may call this (it holds the
 * launch token and does the encrypted storage); the window never sends keys through here. In plain-browser
 * development, where no token exists, the key stays in memory only and is lost on restart.
 */
export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const token = process.env.FLINT_INTERNAL_TOKEN;
  if (token && req.headers.get("x-flint-token") !== token) return json({ error: "Forbidden" }, 403);
  const b = (await req.json().catch(() => ({}))) as { provider?: string; key?: string };
  if ((b.provider !== "anthropic" && b.provider !== "openai") || !b.key?.trim()) return json({ error: "Bad request." }, 400);
  state.keys[b.provider] = b.key.trim();
  return json({ ok: true });
}

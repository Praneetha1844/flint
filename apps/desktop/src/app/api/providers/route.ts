import { detectClis } from "@flint/core";
import { guard, json } from "@/server/guard";
import { getKey } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Detection spawns each CLI to read its version, about a second in total, so remember it briefly.
let cache: { at: number; clis: Awaited<ReturnType<typeof detectClis>> } | undefined;

export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  if (!cache || Date.now() - cache.at > 20_000) cache = { at: Date.now(), clis: await detectClis() };
  return json({ clis: cache.clis, keys: { anthropic: !!getKey("anthropic"), openai: !!getKey("openai") } });
}

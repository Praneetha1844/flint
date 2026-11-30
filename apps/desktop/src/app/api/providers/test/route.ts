import os from "node:os";
import { type CliId, testBackend } from "@flint/core";
import { guard, json } from "@/server/guard";
import { makeBackend, type BackendChoice } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHOICES: BackendChoice[] = ["claude-code", "opencode", "native-anthropic", "native-openai"];

/** Sends one tiny prompt through the real backend. Costs tokens, so it only runs when the user clicks Test. */
export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { choice?: BackendChoice; opencodeModel?: string };
  if (!body.choice || !CHOICES.includes(body.choice)) return json({ error: "Unknown provider." }, 400);
  try {
    const backend = makeBackend(body.choice, { opencodeModel: body.opencodeModel });
    return json(await testBackend(backend, os.tmpdir()));
  } catch (e) {
    return json({ ok: false, message: e instanceof Error ? e.message : String(e), ms: 0 });
  }
}

export type { CliId };

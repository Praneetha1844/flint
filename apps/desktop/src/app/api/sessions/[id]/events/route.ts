import type { FlintEvent } from "@flint/core";
import { guard } from "@/server/guard";
import { state } from "@/server/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Server-sent events: replays everything from `from` (or Last-Event-ID + 1), then streams live. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const live = state.sessions.get((await ctx.params).id);
  if (!live) return new Response("Not running in this app session. Use the log.", { status: 404 });

  const last = req.headers.get("last-event-id");
  const from = last !== null ? Number(last) + 1 : Number(new URL(req.url).searchParams.get("from") ?? 0);
  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let next = Math.max(0, from);
      const flush = () => {
        for (; next < live.events.length; next++) controller.enqueue(enc.encode(`id: ${next}\ndata: ${JSON.stringify(live.events[next])}\n\n`));
      };
      const onEvent = (_: FlintEvent) => flush();
      flush();
      live.listeners.add(onEvent);
      const ping = setInterval(() => controller.enqueue(enc.encode(": ping\n\n")), 15_000);
      cleanup = () => {
        clearInterval(ping);
        live.listeners.delete(onEvent);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel: () => cleanup(),
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}

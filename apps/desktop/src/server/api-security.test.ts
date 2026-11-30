import { afterEach, describe, expect, it } from "vitest";
import { GET as getLog } from "@/app/api/sessions/[id]/log/route";
import { GET as getKeys, POST as postKeys } from "@/app/api/settings/keys/route";
import { POST as postShutdown } from "@/app/api/shutdown/route";
import { guard } from "./guard";
import { state } from "./registry";

const TOKEN = "launch-token-123";
const req = (url: string, headers: Record<string, string> = {}, init: RequestInit = {}) => new Request(url, { ...init, headers: { host: new URL(url).host, ...headers } });

afterEach(() => {
  delete process.env.FLINT_INTERNAL_TOKEN;
  state.keys = {};
});

describe("guard", () => {
  it("lets a plain local request through when there is no launch token (browser development)", () => {
    expect(guard(req("http://127.0.0.1:3210/api/sessions"))).toBeNull();
    expect(guard(req("http://localhost:3210/api/sessions"))).toBeNull();
  });

  it("refuses a Host that is not local, which is how DNS rebinding arrives", () => {
    const r = guard(req("http://attacker.example:3210/api/sessions", { host: "attacker.example:3210" }));
    expect(r?.status).toBe(403);
  });

  it("refuses a request whose Origin is another site", () => {
    const r = guard(req("http://127.0.0.1:3210/api/sessions", { origin: "https://evil.example" }));
    expect(r?.status).toBe(403);
  });

  it("accepts an Origin that matches the host", () => {
    expect(guard(req("http://127.0.0.1:3210/api/sessions", { origin: "http://127.0.0.1:3210" }))).toBeNull();
  });

  it("requires the launch cookie when a token is set, and accepts it among other cookies", () => {
    process.env.FLINT_INTERNAL_TOKEN = TOKEN;
    expect(guard(req("http://127.0.0.1:3210/api/sessions"))?.status).toBe(403);
    expect(guard(req("http://127.0.0.1:3210/api/sessions", { cookie: "flint_token=wrong" }))?.status).toBe(403);
    expect(guard(req("http://127.0.0.1:3210/api/sessions", { cookie: `theme=dark; flint_token=${TOKEN}` }))).toBeNull();
  });
});

describe("routes behind the guard", () => {
  it("refuse a request from another origin", async () => {
    const r = await getKeys(req("http://127.0.0.1:3210/api/settings/keys", { origin: "https://evil.example" }));
    expect(r.status).toBe(403);
  });

  it("only the desktop shell's main process may save a key, and a key is never returned", async () => {
    process.env.FLINT_INTERNAL_TOKEN = TOKEN;
    const cookie = { cookie: `flint_token=${TOKEN}`, "content-type": "application/json" };
    const body = JSON.stringify({ provider: "openai", key: "sk-test-123" });

    // The page has the cookie but not the internal header, so it cannot save a key.
    expect((await postKeys(req("http://127.0.0.1:3210/api/settings/keys", cookie, { method: "POST", body }))).status).toBe(403);
    expect(state.keys.openai).toBeUndefined();

    // The main process sends both.
    expect((await postKeys(req("http://127.0.0.1:3210/api/settings/keys", { ...cookie, "x-flint-token": TOKEN }, { method: "POST", body }))).status).toBe(200);
    expect(state.keys.openai).toBe("sk-test-123");

    const read = await getKeys(req("http://127.0.0.1:3210/api/settings/keys", cookie));
    expect(await read.json()).toEqual({ anthropic: false, openai: true }); // booleans only
    expect(JSON.stringify(await getKeys(req("http://127.0.0.1:3210/api/settings/keys", cookie)).then((r) => r.text()))).not.toContain("sk-test-123");
  });

  it("refuses an unknown provider or an empty key", async () => {
    const h = { "content-type": "application/json" };
    for (const body of [{ provider: "evil", key: "x" }, { provider: "openai", key: "   " }, { provider: "openai" }]) {
      expect((await postKeys(req("http://127.0.0.1:3210/api/settings/keys", h, { method: "POST", body: JSON.stringify(body) }))).status).toBe(400);
    }
  });

  it("shutdown needs the internal header as well as the cookie", async () => {
    process.env.FLINT_INTERNAL_TOKEN = TOKEN;
    const cookie = { cookie: `flint_token=${TOKEN}` };
    expect((await postShutdown(req("http://127.0.0.1:3210/api/shutdown", cookie, { method: "POST" }))).status).toBe(403);
    expect((await postShutdown(req("http://127.0.0.1:3210/api/shutdown", { ...cookie, "x-flint-token": TOKEN }, { method: "POST" }))).status).toBe(200);
  });

  it("does not let a session id reach outside the sessions folder", async () => {
    for (const id of ["../secret", "..%2Fsecret", "s_x/../../y", "con", ""]) {
      const r = await getLog(req("http://127.0.0.1:3210/api/sessions/x/log"), { params: Promise.resolve({ id }) });
      expect(r.status).toBe(404);
    }
  });
});

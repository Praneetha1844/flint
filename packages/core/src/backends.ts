import type { AgentBackend } from "./events";
import { backendFor } from "./detect";
import { resolveModel } from "./models";
import { createNativeBackend } from "./native";

export type BackendChoice = "claude-code" | "opencode" | "native-anthropic" | "native-openai";
export const BACKEND_LABEL: Record<BackendChoice, string> = {
  "claude-code": "Claude Code",
  opencode: "OpenCode",
  "native-anthropic": "Flint · Anthropic",
  "native-openai": "Flint · OpenAI",
};

/** One place that turns a user's choice into a backend, so the app and the benchmark build them the same way. */
export function createBackend(choice: BackendChoice, o: { opencodeModel?: string; nativeModel?: string; apiKey?: string; /** Flint-native only. Default on. */ compaction?: boolean } = {}): AgentBackend {
  if (choice === "claude-code") return backendFor("claude-code");
  if (choice === "opencode") {
    const [providerID, ...rest] = (o.opencodeModel ?? "").split("/");
    return backendFor("opencode", { opencodeModel: providerID && rest.length ? { providerID, modelID: rest.join("/") } : undefined });
  }
  const provider = choice === "native-anthropic" ? "anthropic" : "openai";
  if (!o.apiKey) throw new Error(`Add a ${provider === "anthropic" ? "Anthropic" : "OpenAI"} API key to use Flint's own agent.`);
  const model = o.nativeModel || (provider === "anthropic" ? "claude-sonnet-5-5" : "gpt-5.5");
  return createNativeBackend({ model: resolveModel({ provider, model, apiKey: o.apiKey }), name: `flint-${provider}`, compaction: o.compaction === false ? false : {} });
}

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ModelSpec = { provider: "anthropic" | "openai"; model: string; apiKey: string };

export function resolveModel(spec: ModelSpec): LanguageModel {
  return spec.provider === "anthropic"
    ? createAnthropic({ apiKey: spec.apiKey })(spec.model)
    : createOpenAI({ apiKey: spec.apiKey })(spec.model);
}

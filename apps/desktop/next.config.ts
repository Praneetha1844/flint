import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@flint/core"],
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // Bundling a child-process-heavy package breaks nothing, but keeping it external keeps builds fast.
  serverExternalPackages: ["ai", "@ai-sdk/anthropic", "@ai-sdk/openai"],
  devIndicators: false,
  agentRules: false,
};
export default config;

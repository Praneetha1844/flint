import { generateText, type LanguageModel, type ModelMessage } from "ai";

export type CompactionOptions = {
  /** The model's context window in tokens. Default 200,000. */
  contextWindow?: number;
  /** Compact when usage passes this share of the window. Default 0.8. */
  threshold?: number;
  /** How many of the newest messages to keep word for word. Default 6. */
  keepRecent?: number;
};

const SUMMARY_PROMPT = [
  "You are compacting the history of a coding agent's session so it can continue with less context.",
  "Write a dense summary of the work shown: what the user asked, which files were read or changed and how,",
  "commands run and their outcomes, decisions made, and what is still left to do.",
  "Keep exact file paths, function names and error messages. No preamble.",
].join(" ");

/**
 * Splits the history into the task (first message), the middle to summarize, and the recent tail to keep.
 * The tail never starts with a tool result, because its tool call would be summarized away and the
 * provider would reject the orphaned result.
 */
export function splitForCompaction(messages: ModelMessage[], keepRecent: number) {
  let cut = Math.max(1, messages.length - keepRecent);
  while (cut > 1 && messages[cut]?.role === "tool") cut--;
  return { head: messages.slice(0, 1), middle: messages.slice(1, cut), tail: messages.slice(cut) };
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

function render(messages: ModelMessage[]): string {
  const lines: string[] = [];
  for (const m of messages) {
    if (typeof m.content === "string") {
      lines.push(`${m.role}: ${clip(m.content, 1500)}`);
      continue;
    }
    for (const part of m.content as Array<Record<string, unknown>>) {
      if (part.type === "text") lines.push(`${m.role}: ${clip(String(part.text), 1500)}`);
      else if (part.type === "tool-call") lines.push(`tool call ${String(part.toolName)}: ${clip(JSON.stringify(part.input), 400)}`);
      else if (part.type === "tool-result") lines.push(`tool result: ${clip(JSON.stringify((part.output as { value?: unknown })?.value ?? part.output), 600)}`);
    }
  }
  return clip(lines.join("\n"), 40_000);
}

/** Summarizes the middle of the history with the same model. Returns null when there is nothing worth compacting. */
export async function compactMessages(model: LanguageModel, messages: ModelMessage[], keepRecent: number): Promise<{ messages: ModelMessage[]; summarized: number } | null> {
  const { head, middle, tail } = splitForCompaction(messages, keepRecent);
  if (middle.length < 2) return null;
  const { text } = await generateText({ model, instructions: SUMMARY_PROMPT, prompt: render(middle) });
  return { messages: [...head, { role: "user", content: `[Summary of earlier work in this session]\n${text}` }, ...tail], summarized: middle.length };
}

/** Rough size when no real usage number exists yet: about 4 characters per token. */
export const estimateTokens = (messages: ModelMessage[]) => Math.ceil(JSON.stringify(messages).length / 4);

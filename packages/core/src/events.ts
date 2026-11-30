import type { ApprovalBroker } from "./approvals";

export type PermissionMode = "ask" | "auto-edit" | "auto";
export type Decision = "once" | "always" | "deny";
export type Todo = { content: string; status: "pending" | "in_progress" | "done" };

/** The one event stream every backend (native loop or CLI adapter) emits and the UI renders. */
export type FlintEvent =
  | { type: "session_start"; sessionId: string; backend: string; workspace: string; mode: PermissionMode }
  | { type: "user_message"; text: string }
  | { type: "text_delta"; text: string }
  | { type: "thinking"; text: string }
  | { type: "tool_call"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; output: string; isError?: boolean }
  | { type: "approval_request"; id: string; tool: string; summary: string; /** What the action would change, as +/- lines, when known. */ detail?: string }
  | { type: "approval_response"; id: string; decision: Decision }
  | { type: "blocked"; tool: string; summary: string; reason: string }
  | { type: "todo_update"; todos: Todo[] }
  /** The loop summarized older messages to stay inside the model window. */
  | { type: "compacted"; summarizedMessages: number; tokensBefore: number }
  /** An increment. Consumers add up every usage event in a run. */
  | { type: "usage"; inputTokens: number; outputTokens: number; costUsd?: number }
  | { type: "error"; message: string; retryable: boolean }
  | { type: "done"; reason: "complete" | "aborted" | "error" };

export interface RunInput {
  prompt: string;
  workspace: string;
  mode: PermissionMode;
  signal?: AbortSignal;
}

export interface AgentBackend {
  readonly name: string;
  run(input: RunInput, approvals: ApprovalBroker): AsyncIterable<FlintEvent>;
  /** Stops any process the backend started. */
  dispose?(): Promise<void>;
}

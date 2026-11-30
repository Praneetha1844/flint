import type { Decision } from "./events";

/** Holds pending approval requests. The loop awaits `request`; the UI answers through `resolve`. */
export class ApprovalBroker {
  private pending = new Map<string, (d: Decision) => void>();

  request(id: string): Promise<Decision> {
    return new Promise((resolve) => this.pending.set(id, resolve));
  }

  /** Returns false when no request with that id is waiting (already answered or unknown). */
  resolve(id: string, decision: Decision): boolean {
    const r = this.pending.get(id);
    if (!r) return false;
    this.pending.delete(id);
    r(decision);
    return true;
  }

  /** Denies everything still waiting, so an aborted run never hangs. */
  cancelAll(): void {
    for (const r of this.pending.values()) r("deny");
    this.pending.clear();
  }
}

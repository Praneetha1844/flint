"use client";
import type { FlintEvent } from "@flint/core";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { initialState, reduce, reduceAll, type ViewState } from "./reduce";

/**
 * Follows one session. A running session streams over server-sent events (and replays its history on
 * reconnect). A session from an earlier launch has no live stream, so it loads from its log and is read-only.
 */
export function useSession(id: string) {
  const [state, setState] = useState<ViewState>(initialState);
  const [live, setLive] = useState<boolean | null>(null);
  const received = useRef(0);

  useEffect(() => {
    let cancelled = false;
    received.current = 0;
    setState(initialState);
    setLive(null);
    const es = new EventSource(`/api/sessions/${id}/events`);
    es.onopen = () => setLive(true);
    es.onmessage = (m) => {
      received.current++;
      setState((s) => reduce(s, JSON.parse(m.data) as FlintEvent, Date.now()));
    };
    es.onerror = () => {
      // A 404 closes the stream for good; a network blip stays CONNECTING and retries by itself.
      if (es.readyState === EventSource.CLOSED && received.current === 0) {
        es.close();
        api.log(id).then(
          (events) => !cancelled && (setLive(false), setState(reduceAll(events))),
          () => !cancelled && setLive(false),
        );
      }
    };
    return () => {
      cancelled = true;
      es.close();
    };
  }, [id]);

  return { state, live };
}

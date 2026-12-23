import { useEffect, useRef, useState } from "react";
import type { Row } from "./model";

type Result = { rows: Row[]; needle: string; matches: Set<string> };

export function useSearch(rows: Row[], search: string) {
  const needle = search.trim().toLowerCase();
  const [result, show] = useState<Result>();
  const [failed, fail] = useState(false);
  const worker = useRef<Worker | null>(null);
  const cache = useRef(new Map<string, Row>());
  const sequence = useRef(0);
  const large = rows.length >= 100 && !failed;
  useEffect(() => {
    if (!large) return;
    try {
      const thread = new Worker(new URL("./search.worker.ts", import.meta.url), { type: "module" });
      worker.current = thread;
      thread.onerror = () => fail(true);
      return () => {
        worker.current = null;
        thread.terminate();
        cache.current.clear();
        show(undefined);
      };
    } catch {
      fail(true);
    }
  }, [large]);

  // Update the index only on data changes. Worker messages arrive in FIFO order.
  useEffect(() => {
    const thread = worker.current;
    if (!large || !thread) return;
    const previous = cache.current;
    const next = new Map(rows.map((row) => [row.key, row]));
    cache.current = next;
    const changed = rows.filter((row) => previous.get(row.key) !== row);
    const removed = Array.from(previous.keys()).filter((key) => !next.has(key));
    if (changed.length || removed.length) thread.postMessage({ changed, removed });
  }, [rows, large]);

  useEffect(() => {
    const thread = worker.current;
    if (!large || !thread || !needle) {
      show(undefined);
      return;
    }
    const request = ++sequence.current;
    thread.onmessage = ({ data }) => {
      if (data.request === request) show({ rows, needle, matches: new Set(data.matches) });
    };
    thread.postMessage({ needle, request });
    return () => {
      thread.onmessage = null;
    };
  }, [rows, needle, large]);
  if (!large || !needle) return undefined;
  // An old result must never expose edit/delete controls for an unrelated query.
  return result?.rows === rows && result.needle === needle ? result.matches : null;
}

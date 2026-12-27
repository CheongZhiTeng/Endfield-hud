import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { benchmarkSample } from "../hud/fixture";
import { clickTone } from "../hud/sound";
import {
  empty,
  type LinkId,
  type RecordId,
  type Row,
  remaining,
  reminder,
  type Snapshot,
  services,
  today,
} from "./model";
import { type Change, Conflict, mutateRow, type Scope, transact } from "./store";
export function useRuntime(zone: string, volume: number) {
  const [data, setData] = useState<Snapshot>(empty);
  const [status, setStatus] = useState("Loading");
  const [day, setDay] = useState(() => today(zone));
  const [timer, setTimer] = useState({ seconds: 1500, duration: 1500, end: 0 });
  const channel = useRef<BroadcastChannel | null>(null);
  const beforeLeave = useRef<null | (() => Promise<boolean>)>(null);
  const refresh = useCallback(async (change?: Change, scope?: Scope) => {
    const state = await transact(change, scope);
    setData((prev) =>
      !scope
        ? state
        : scope === "links"
          ? { ...prev, links: state.links }
          : { ...prev, lists: { ...prev.lists, [scope]: state.lists[scope] ?? [] } },
    );
    if (change) channel.current?.postMessage(scope ?? null);
  }, []);
  const run = useCallback(
    async (change?: Change, scope?: Scope) => {
      try {
        await refresh(change, scope);
        setStatus(change ? "Saved" : "");
        return true;
      } catch (error) {
        if (error instanceof Conflict) {
          await refresh(undefined, scope).catch(() => {});
          setStatus("Changed elsewhere");
        } else setStatus("Storage unavailable");
        return false;
      }
    },
    [refresh],
  );
  const changeRow = useCallback(
    async (id: RecordId, key: string, edit?: (latest: Row | undefined) => Row | undefined) => {
      try {
        const row = await mutateRow(id, key, edit);
        setData((prev) => {
          const list = prev.lists[id] ?? [];
          const index = list.findIndex((r) => r.key === key);
          const next = row
            ? index < 0
              ? [row, ...list]
              : list.with(index, row)
            : list.filter((r) => r.key !== key);
          return { ...prev, lists: { ...prev.lists, [id]: next } };
        });
        if (edit) {
          channel.current?.postMessage({ id, key });
          setStatus("Saved");
        }
        return true;
      } catch (error) {
        if (error instanceof Conflict) {
          await refresh(undefined, id).catch(() => {});
          setStatus("Changed elsewhere");
        } else setStatus("Storage unavailable");
        return false;
      }
    },
    [refresh],
  );
  useEffect(() => {
    if (benchmarkSample) {
      setData({
        ...empty,
        lists: {
          "003": [
            {
              key: "sample",
              updated: 1,
              values: { title: "Benchmark note", note: "Local sample" },
              done: false,
              days: [],
            },
          ],
        },
      });
      setStatus("");
      return;
    }
    void run();
    if (typeof BroadcastChannel === "undefined") return;
    const updates = new BroadcastChannel("endfield-tools-v3");
    channel.current = updates;
    updates.onmessage = ({ data }) => {
      if (data && typeof data === "object") void changeRow(data.id, data.key);
      else void run(undefined, data ?? undefined);
    };
    return () => {
      channel.current = null;
      updates.close();
    };
  }, [run, changeRow]);
  useEffect(() => {
    const update = () => setDay(today(zone));
    update();
    const interval = setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [zone]);
  useEffect(() => {
    if (!timer.end) return;
    let timeout = 0;
    let finished = false;
    function tick() {
      clearTimeout(timeout);
      const remainingMs = timer.end - Date.now();
      if (remainingMs > 0) {
        timeout = window.setTimeout(tick, remainingMs);
        return;
      }
      if (!finished) clickTone(volume);
      finished = true;
      setTimer((prev) => (prev.end === timer.end ? { ...prev, seconds: 0, end: 0 } : prev));
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timer.end, volume]);
  const update = useCallback(
    (id: RecordId, edit: (rows: Row[]) => Row[]) =>
      run((s) => ({ ...s, lists: { ...s.lists, [id]: edit(s.lists[id] ?? []) } }), id),
    [run],
  );
  const setLink = (id: LinkId, url: string, expected: string) =>
    run((s) => {
      if ((s.links[id] ?? services[id]) !== expected) throw new Conflict();
      const links = { ...s.links };
      if (url) links[id] = url;
      else delete links[id];
      return { ...s, links };
    }, "links");
  const timerBadge = timer.end ? "▶" : timer.seconds === 0 ? "✓" : "";
  const badges = useMemo(() => {
    const count = data.lists["002"]?.filter((r) => !r.done).length;
    const badges: Record<string, string> = {
      "002": count ? String(count) : "",
      "004": timerBadge,
      "042": data.lists["042"]?.some((r) => reminder(remaining(r.values.due ?? "", day)))
        ? "!"
        : "",
      "072": data.lists["072"]?.some((r) => {
        const n = remaining(r.values.due ?? "", day);
        return n >= 0 && n <= 7;
      })
        ? "!"
        : "",
    };
    return badges;
  }, [timerBadge, data.lists, day]);
  return {
    beforeLeave,
    data,
    day,
    zone,
    run,
    status,
    update,
    changeRow,
    setLink,
    timer,
    setTimer,
    badges,
    volume,
  };
}
export const Tools = createContext<ReturnType<typeof useRuntime> | null>(null);
export function useTools() {
  const runtime = useContext(Tools);
  if (!runtime) throw Error("Missing module provider");
  return runtime;
}

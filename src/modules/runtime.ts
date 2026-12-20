import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { clickTone } from "../hud/sound";
import {
  empty,
  type LinkId,
  type RecordId,
  type Row,
  remaining,
  reminder,
  type Snapshot,
  today,
} from "./model";
import { type Change, transact } from "./store";
export function useRuntime(zone: string, volume: number) {
  const [data, setData] = useState<Snapshot>(empty);
  const [status, setStatus] = useState("Loading");
  const [day, setDay] = useState(() => today(zone));
  const [timer, setTimer] = useState({ seconds: 1500, duration: 1500, end: 0 });
  const latest = useRef(0);
  const run = useCallback(async (change?: Change) => {
    const generation = ++latest.current;
    try {
      const state = await transact(change);
      if (generation === latest.current) {
        setData(state);
        setStatus(change ? "Saved" : "");
      }
      return true;
    } catch {
      if (generation === latest.current) setStatus("Storage unavailable");
      return false;
    }
  }, []);
  useEffect(() => {
    void run();
  }, [run]);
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
    let finished = false;
    function tick() {
      const seconds = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
      if (!seconds && !finished) {
        finished = true;
        clickTone(volume);
      }
      setTimer((prev) =>
        prev.end === timer.end && prev.seconds !== seconds
          ? { ...prev, seconds, end: seconds ? prev.end : 0 }
          : prev,
      );
    }
    const interval = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timer.end, volume]);
  const update = useCallback(
    (id: RecordId, edit: (rows: Row[]) => Row[]) =>
      run((s) => ({ ...s, lists: { ...s.lists, [id]: edit(s.lists[id] ?? []) } })),
    [run],
  );
  const setLink = (id: LinkId, url: string) =>
    run((s) => {
      const links = { ...s.links };
      if (url) links[id] = url;
      else delete links[id];
      return { ...s, links };
    });
  const count = data.lists["002"]?.filter((r) => !r.done).length;
  const badges: Record<string, string> = {
    "002": count ? String(count) : "",
    "004": timer.end ? "▶" : timer.seconds === 0 ? "✓" : "",
    "042": data.lists["042"]?.some((r) => reminder(remaining(r.values.due ?? "", day))) ? "!" : "",
    "072": data.lists["072"]?.some((r) => {
      const n = remaining(r.values.due ?? "", day);
      return n >= 0 && n <= 7;
    })
      ? "!"
      : "",
  };
  return { data, day, zone, run, status, update, setLink, timer, setTimer, badges, volume };
}
export const Tools = createContext<ReturnType<typeof useRuntime> | null>(null);
export function useTools() {
  const runtime = useContext(Tools);
  if (!runtime) throw Error("Missing module provider");
  return runtime;
}

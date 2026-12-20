import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useText } from "../hud/locale";
import { type RecordId, type Row, validFields } from "./model";
import { useTools } from "./runtime";
import { Conflict } from "./store";

export function sameVersion(a: Row | undefined, b: Row | undefined) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.updated === b.updated &&
      a.done === b.done &&
      JSON.stringify(a.values) === JSON.stringify(b.values) &&
      JSON.stringify(a.days) === JSON.stringify(b.days))
  );
}

export function useDraft(id: RecordId) {
  const { update, beforeLeave } = useTools();
  const t = useText();
  const [draft, edit] = useState<Row>();
  const [status, setStatus] = useState("");
  const [error, fail] = useState("");
  const base = useRef<Row | undefined>(undefined);
  const pending = useRef<Row | undefined>(undefined);
  const timer = useRef(0);
  const writing = useRef<Promise<boolean> | undefined>(undefined);
  const automatic = id === "003";

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (writing.current) return writing.current;
    async function drain() {
      while (pending.current) {
        const row = pending.current;
        if (!validFields(id, row.values)) {
          fail("Check required fields");
          setStatus("Unsaved");
          return false;
        }
        setStatus("Saving");
        const original = base.current;
        const fresh = { ...row, updated: Math.max(Date.now(), (original?.updated ?? 0) + 1) };
        let conflict = false;
        const saved = await update(id, (list) => {
          const latest = list.find((r) => r.key === row.key);
          if (!sameVersion(original, latest)) {
            conflict = true;
            throw new Conflict();
          }
          return latest ? list.map((r) => (r === latest ? fresh : r)) : [fresh, ...list];
        });
        if (!saved) {
          fail(conflict ? "Changed elsewhere" : "Storage unavailable");
          setStatus("Unsaved");
          return false;
        }
        base.current = fresh;
        if (pending.current === row) pending.current = undefined;
      }
      fail("");
      setStatus("Saved");
      return true;
    }
    writing.current = drain().finally(() => {
      writing.current = undefined;
    });
    return writing.current;
  }, [id, update]);

  const close = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = undefined;
    edit(undefined);
    fail("");
    setStatus("");
  }, []);
  const leave = useCallback(async () => {
    if (!pending.current) return true;
    if (automatic && validFields(id, pending.current.values)) return flush();
    if (!confirm(t("Discard changes?"))) return false;
    if (writing.current) await writing.current;
    close();
    return true;
  }, [automatic, close, flush, id, t]);
  const active = !!draft;
  useLayoutEffect(() => {
    if (!active) return;
    beforeLeave.current = leave;
    function background() {
      if (automatic && pending.current && validFields(id, pending.current.values)) void flush();
    }
    function visibility() {
      if (document.hidden) background();
    }
    function warn(e: BeforeUnloadEvent) {
      if (pending.current) {
        background();
        e.preventDefault();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", background);
    return () => {
      beforeLeave.current = null;
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", background);
    };
  }, [active, automatic, beforeLeave, flush, id, leave]);
  useLayoutEffect(() => () => clearTimeout(timer.current), []);

  function begin(row: Row, existing?: Row) {
    base.current = existing;
    pending.current = undefined;
    edit(row);
    fail("");
    setStatus(existing ? "Saved" : "Unsaved");
  }
  function modify(row: Row) {
    edit(row);
    pending.current = row;
    setStatus("Unsaved");
    clearTimeout(timer.current);
    if (error === "Changed elsewhere") return;
    fail("");
    if (automatic && validFields(id, row.values))
      timer.current = window.setTimeout(() => void flush(), 350);
  }
  async function submit(row: Row, copy = false) {
    if (copy) {
      row = { ...row, key: crypto.randomUUID() };
      begin(row);
    }
    if (!base.current || pending.current) pending.current = row;
    if (await flush()) {
      close();
      return true;
    }
    return false;
  }
  return { draft, begin, modify, submit, leave, close, error, draftStatus: status };
}

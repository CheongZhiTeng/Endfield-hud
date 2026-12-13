import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { cameraRotation, cameraTiming } from "../navigation/camera";
import { nextIndex, reveal } from "../navigation/input";
import { type Entry, geometry, pairAt, sample } from "../navigation/layout";
import { moduleTransition, standardEasing } from "../navigation/motion";
import { useScroll } from "../navigation/useScroll";
import "./lab.css";

const preference = matchMedia("(prefers-reduced-motion: reduce)");
function subscribe(listener: () => void) {
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}
const metrics = { step: 108, scale: 1, viewport: 540, depths: [0, 0, 0, 0, 0, 0, 0] };
const fixtures = Array.from({ length: 100 }, (_, i) => ({
  id: String(i + 1).padStart(3, "0"),
  label: `Sample ${i + 1}`,
}));

function Lab() {
  const [count, setCount] = useState(27);
  const [reverse, setReverse] = useState(false);
  const [reduce, setReduce] = useState(false);
  const systemReduce = useSyncExternalStore(subscribe, () => preference.matches);
  const entries = fixtures.slice(0, count);
  if (reverse) entries.reverse();
  return (
    <main>
      <header>
        <strong>
          <span className="mark" /> ENDFIELD <span>/</span> PRIVATE
        </strong>
        <small>LOCAL DEVELOPMENT</small>
      </header>
      <div className="toolbar">
        <label>
          Test items{" "}
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[0, 1, 9, 27, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button type="button" aria-pressed={reverse} onClick={() => setReverse(!reverse)}>
          Reverse order
        </button>
        <label>
          <input
            type="checkbox"
            disabled={systemReduce}
            checked={reduce || systemReduce}
            onChange={(e) => setReduce(e.target.checked)}
          />{" "}
          Reduce motion
        </label>
      </div>
      <Navigation key={count} entries={entries} reduced={reduce || systemReduce} />
      <footer>Scroll or drag to browse. Use the arrow keys to move, then Enter to select.</footer>
    </main>
  );
}

function Navigation({ entries, reduced }: { entries: Entry[]; reduced: boolean }) {
  const layout = geometry(entries.length, metrics);
  const { hidden, pitch, viewport } = layout;
  const { handlers, motion, position, scroll, jump } = useScroll(hidden, viewport, reduced);
  const [selected, setSelected] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const pending = useRef<string | null>(null);
  const initialId = useRef(entries[0]?.id);
  const tiles = sample(entries, layout, position);
  const tabStop =
    tiles.find((t) => t.visible && t.entry.id === focused) ?? tiles.find((t) => t.visible);
  const active = entries.find((e) => e.id === selected);
  const progress = hidden ? Math.min(1, Math.max(0, 1 - position)) : 0;

  function focusItem(index: number) {
    const id = entries[index]?.id;
    if (!id) return;
    pending.current = id;
    setFocused(id);
    jump(reveal(index, progress * hidden, pitch, viewport));
  }
  useLayoutEffect(() => {
    if (initialId.current !== entries[0]?.id) {
      initialId.current = entries[0]?.id;
      const index = entries.findIndex((e) => e.id === focused);
      if (index >= 0) jump(reveal(index, progress * hidden, pitch, viewport));
    }
    const id = pending.current;
    if (id) {
      handlers.ref.current
        ?.querySelector<HTMLButtonElement>(`[data-item="${id}"]`)
        ?.focus({ preventScroll: true });
      pending.current = null;
    }
  });
  return (
    <section
      onPointerMove={(e) => {
        const node = handlers.ref.current;
        if (!node || reduced || e.pointerType !== "mouse" || e.buttons) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const pitch = 4 * (0.5 - (e.clientY - rect.top) / rect.height);
        const yaw = 6 * ((e.clientX - rect.left) / rect.width - 0.5);
        node.style.rotate = cameraRotation(pitch, yaw);
      }}
      onPointerLeave={() => {
        if (handlers.ref.current) handlers.ref.current.style.rotate = "none";
      }}
    >
      <div className="readout">
        <small>RIGHT MENU / MOTION TEST</small>
        <h1>Navigation lab</h1>
        <div className="dial" style={{ "--progress": `${progress}turn` } as React.CSSProperties}>
          <div>
            <small>SELECTED</small>
            <output>{active?.id ?? "—"}</output>
            <span>{Math.round(progress * 100)}% scrolled</span>
          </div>
        </div>
      </div>
      <div className="controls">
        <button
          className="arrow"
          type="button"
          aria-label="Scroll up"
          disabled={!hidden || !motion.canScroll(-1)}
          onClick={() => scroll(-pitch)}
        >
          ↑
        </button>
        <div
          className="window"
          {...handlers}
          style={{
            transition: reduced ? "none" : `rotate 160ms ${cameraTiming}`,
            rotate: reduced ? "none" : undefined,
          }}
        >
          {!entries.length && <p>No test items</p>}
          {tiles.map(({ entry, index, column, y, depth, visible }) => {
            const point = pairAt(y / pitch - 0.5, column);
            const x = 180 + (point.x - 1370) * 1.08;
            const top = y + Math.sin(point.angle) * (column ? 1 : -1) * 22;
            return (
              <button
                type="button"
                key={entry.id}
                data-item={entry.id}
                className="tile"
                disabled={!visible}
                tabIndex={tabStop?.entry === entry ? 0 : -1}
                aria-pressed={entry.id === selected}
                style={{
                  left: `${x / 3.6}%`,
                  top: `${top / 5.4}%`,
                  transform: `translate3d(-50%,-50%,${depth}px) rotate(${point.angle * 0.32}rad)`,
                  transition: reduced
                    ? "none"
                    : `background-color 120ms ${standardEasing}, color ${moduleTransition}`,
                }}
                onFocus={() => setFocused(entry.id)}
                onKeyDown={(e) => {
                  const next = nextIndex(e.key, index, entries.length);
                  if (next === undefined) return;
                  e.preventDefault();
                  focusItem(next);
                }}
                onClick={() => setSelected(entry.id)}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
        <button
          className="arrow"
          type="button"
          aria-label="Scroll down"
          disabled={!hidden || !motion.canScroll(1)}
          onClick={() => scroll(pitch)}
        >
          ↓
        </button>
      </div>
    </section>
  );
}
const root = document.getElementById("root");
if (root) {
  const app = createRoot(root);
  app.render(<Lab />);
  import.meta.hot?.dispose(() => app.unmount());
}

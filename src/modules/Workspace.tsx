import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { useText } from "../hud/locale";
import { descriptions, type Item, type ModuleId } from "../hud/registry";
import type { LinkId, RecordId } from "./model";
import { useTools } from "./runtime";
import { LinkEditor } from "./Services";
import { Calculator, Timer } from "./Temporary";

const Records = lazy(() => import("./Records"));
const QR = lazy(() => import("./QR"));

export default function Workspace({
  item,
  home,
  lock,
}: {
  item: Item;
  home: () => void;
  lock: (b: boolean) => void;
}) {
  const t = useText(),
    { status } = useTools();
  const [large, enlarge] = useState(
    () => item.kind === "calculator" && Math.min(innerWidth, innerHeight) < 620,
  );
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; top: number; active: boolean } | null>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!large || !dialog) return;
    dialog.close();
    dialog.showModal();
    lock(true);
    return () => {
      dialog.close();
      lock(false);
    };
  }, [large, lock]);
  useLayoutEffect(() => {
    if (!large) ref.current?.setAttribute("open", "");
  }, [large]);
  return (
    <dialog
      ref={ref}
      className="module-info workspace"
      data-large={large}
      aria-labelledby="tool-heading"
      onCancel={(e) => {
        e.preventDefault();
        enlarge(false);
      }}
    >
      <header>
        <button type="button" aria-label={t("Music player")} onClick={home}>
          ←
        </button>
        <b>{item.id}</b>
        <h2 id="tool-heading">{item.label}</h2>
        <button
          type="button"
          aria-label={t(large ? "Collapse" : "Expand")}
          onClick={() => enlarge(!large)}
        >
          {large ? "−" : "⛶"}
        </button>
      </header>
      <div
        className="tool-body"
        onPointerDown={(e) => {
          drag.current = null;
          if (
            innerHeight > innerWidth &&
            e.pointerType === "touch" &&
            !(e.target as Element).closest("input,textarea,select")
          )
            drag.current = { x: e.clientX, top: e.currentTarget.scrollTop, active: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.buttons) return;
          const dx = e.clientX - d.x;
          if (!d.active && Math.abs(dx) < 6) return;
          d.active = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.scrollTop =
            d.top +
            (dx * e.currentTarget.offsetHeight) / e.currentTarget.getBoundingClientRect().width;
        }}
        onClickCapture={(e) => {
          if (drag.current?.active && e.detail) {
            e.preventDefault();
            e.stopPropagation();
          }
          drag.current = null;
        }}
      >
        <div className="hint">{t(descriptions[item.id as ModuleId])}</div>
        <Suspense fallback={<div>{t("Loading")}</div>}>
          {item.kind === "records" ? (
            <Records id={item.id as RecordId} expand={() => enlarge(true)} />
          ) : item.kind === "link" ? (
            <LinkEditor id={item.id as LinkId} />
          ) : item.kind === "timer" ? (
            <Timer />
          ) : item.kind === "calculator" ? (
            <Calculator />
          ) : (
            <QR />
          )}
        </Suspense>
      </div>
      {item.kind === "records" && (
        <footer>
          <span>{t("Local · visible on this device")}</span>
          <span role="status">{status !== "Saved" && t(status)}</span>
        </footer>
      )}
    </dialog>
  );
}

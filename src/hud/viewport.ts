import { useLayoutEffect, useState } from "react";
import { fitStage } from "../navigation/layout";

function measure() {
  const view = window.visualViewport;
  // Keep the layout orientation when the keyboard leaves a short visible strip.
  // A desktop-width viewport can start below scale 1 on a phone. Use the
  // visible height when its width still spans the page, including with an IME.
  // Leave a narrower, pinch-zoomed crop to the browser.
  const layoutWidth = document.documentElement.clientWidth;
  const visible =
    view &&
    view.width > 0 &&
    view.height > 0 &&
    (view.scale === 1 || (view.scale < 1 && Math.abs(view.width - layoutWidth) <= 1))
      ? view
      : null;
  return {
    width: visible?.width ?? (window.innerWidth || 1),
    height: visible?.height ?? (window.innerHeight || 1),
    x: visible?.offsetLeft ?? 0,
    y: visible?.offsetTop ?? 0,
    occluded: !!visible && visible.height < window.innerHeight - 1,
    rotated: window.innerWidth < window.innerHeight,
    dpr: window.devicePixelRatio,
  };
}
export type HudViewport = ReturnType<typeof measure>;

export function useViewport() {
  const [view, setView] = useState(measure);
  useLayoutEffect(() => {
    let pending = 0;
    function read() {
      pending = 0;
      const next = measure();
      if (!window.innerWidth || !window.innerHeight) return;
      setView((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        prev.x === next.x &&
        prev.y === next.y &&
        prev.occluded === next.occluded &&
        prev.rotated === next.rotated &&
        prev.dpr === next.dpr
          ? prev
          : next,
      );
    }
    function schedule() {
      if (!pending) pending = requestAnimationFrame(read);
    }
    const visual = window.visualViewport;
    const events = new AbortController();
    const options = { signal: events.signal };
    for (const key of ["resize", "pageshow", "focus"])
      window.addEventListener(key, schedule, options);
    screen.orientation?.addEventListener("change", schedule, options);
    document.addEventListener("visibilitychange", schedule, options);
    visual?.addEventListener("resize", schedule, options);
    visual?.addEventListener("scroll", schedule, options);
    read();
    return () => {
      events.abort();
      cancelAnimationFrame(pending);
    };
  }, []);
  return view;
}

export function layout(view: HudViewport, zoom: number) {
  const { width, height, rotated } = view;
  const wide = rotated ? height : width;
  const short = rotated ? width : height;
  // Keep readable controls in dialogs and module editors at small scales.
  const compact = short < 620;
  const base = fitStage(wide, short).scale;
  const requested = (base * zoom) / 100;
  const scale = Math.min(requested, wide / 1480, short / 866);
  const left = wide / 2 - 768 * scale;
  const top = short / 2 - 576 * scale;
  const cx = left + 780 * scale;
  const cy = top + 502 * scale;
  return {
    scale,
    compact,
    left,
    top,
    labelScale: requested / scale,
    // An open IME can leave less than 88px for both control bars combined.
    // Only cap their height while the visual viewport is occluded.
    hit: Math.min(view.occluded ? 116 : Infinity, Math.ceil(44 / scale)),
    panelX: view.x + (rotated ? width - cy : cx),
    panelY: view.y + (rotated ? cx : cy),
  };
}

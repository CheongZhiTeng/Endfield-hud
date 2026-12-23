import { frames } from "./frames";
export type Target = 60 | 120 | 144 | 165 | 240;
// Local, opt-in rAF timing. The target is a budget, never a frame limiter.
export function frameStats(intervals: number[], target: Target) {
  const sorted = intervals.slice().sort((a, b) => a - b);
  const total = sorted.reduce((sum, dt) => sum + dt, 0);
  return {
    fps: total > 0 ? (sorted.length * 1000) / total : 0,
    p95: sorted[Math.ceil(0.95 * sorted.length) - 1] ?? 0,
    missed: sorted.filter((dt) => dt > 1500 / target).length,
  };
}

export function monitor(target: Target) {
  const meter = document.createElement("output");
  meter.id = "frame-monitor";
  meter.setAttribute("aria-live", "off");
  meter.style.cssText =
    "position:fixed;top:6px;left:6px;padding:5px 9px;font:12px monospace;background:#080b0fe6;color:#fff5a8;pointer-events:none;z-index:1000;contain:layout paint";
  document.body.append(meter);
  let frame = 0,
    previous = 0;
  let longTasks = 0,
    peak = 0;
  const observer =
    typeof PerformanceObserver !== "undefined" &&
    PerformanceObserver.supportedEntryTypes.includes("longtask")
      ? new PerformanceObserver((list) => {
          longTasks += list.getEntries().length;
        })
      : null;
  observer?.observe({ type: "longtask" });
  const intervals: number[] = [];
  function draw(now: number) {
    if (previous > 0) intervals.push(now - previous);
    peak = Math.max(peak, frames.state.cost);
    previous = now;
    frame = requestAnimationFrame(draw);
  }
  function update() {
    if (!intervals.length) return;
    const { fps, p95, missed } = frameStats(intervals, target);
    meter.textContent = `${fps.toFixed(1)} FPS / ${target} · P95 ${p95.toFixed(1)} ms · >1.5× ${missed}/${intervals.length} · JS ${peak.toFixed(1)} ms · LT ${observer ? longTasks : "–"}`;
    peak = longTasks = 0;
    intervals.length = 0;
  }
  function visibility() {
    cancelAnimationFrame(frame);
    previous = intervals.length = 0;
    meter.textContent = `FPS / ${target} · …`;
    if (!document.hidden) frame = requestAnimationFrame(draw);
  }
  visibility();
  const timer = setInterval(update, 2000);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    document.removeEventListener("visibilitychange", visibility);
    cancelAnimationFrame(frame);
    observer?.disconnect();
    clearInterval(timer);
    meter.remove();
  };
}

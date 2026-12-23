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

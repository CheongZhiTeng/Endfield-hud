import { frameStats, type Target } from "./frameStats.ts";

export function metrics(gaps: number[], target: Target) {
  if (!gaps.length) throw Error("No frame samples");
  const values = gaps.slice().sort((a, b) => a - b);
  const p = (q: number) => values[Math.ceil(values.length * q) - 1] ?? 0;
  const low = (q: number) => {
    const slow = values.slice(-Math.ceil(values.length * q));
    return (1000 * slow.length) / slow.reduce((a, b) => a + b, 0);
  };
  const { fps, p95, missed } = frameStats(gaps, target);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    samples: values.length,
    fps: round(fps),
    p50: round(p(0.5)),
    p95: round(p95),
    p99: round(p(0.99)),
    worst: round(p(1)),
    low1: round(low(0.01)),
    low01: round(low(0.001)),
    latePct: round((100 * missed) / values.length),
  };
}
export function median<T extends Record<string, number>>(rows: T[]): T {
  return Object.fromEntries(
    Object.keys(rows[0] ?? {}).map((k) => {
      const vs = rows.map((row) => row[k] ?? 0).sort((a, b) => a - b);
      const i = Math.floor(vs.length / 2);
      return [k, vs.length % 2 ? (vs[i] ?? 0) : ((vs[i] ?? 0) + (vs[i - 1] ?? 0)) / 2];
    }),
  ) as T;
}
export type Scores = Pick<ReturnType<typeof metrics>, "fps" | "p95" | "low1" | "latePct">;
export function limits(target: Target) {
  return { fps: (target * 59) / 60, p95: 1050 / target, low1: (target * 5) / 6, latePct: 1 };
}
export function withinBudget({ fps, p95, low1, latePct }: Scores, target: Target) {
  const budget = limits(target);
  return fps >= budget.fps && p95 <= budget.p95 && low1 >= budget.low1 && latePct < budget.latePct;
}

import { expect, test } from "vitest";
import { median, metrics, withinBudget } from "../benchMetrics.mjs";

test("slowest one and 0.1 percent use the mean duration of the matching frames", () => {
  const gaps = [...Array(990).fill(8), ...Array(9).fill(20), 100];
  const result = metrics(gaps, 120);
  expect(result).toMatchObject({
    samples: 1000,
    p95: 8,
    p99: 8,
    worst: 100,
    low1: 35.71,
    low01: 10,
    latePct: 1,
  });
  expect(withinBudget(result, 120)).toBe(false);
  expect(median([{ fps: 59 }, { fps: 1 }, { fps: 60 }])).toEqual({ fps: 59 });
  expect(median([{ fps: 59 }, { fps: 60 }])).toEqual({ fps: 59.5 });
  expect(() => metrics([], 60)).toThrow();
});

test("both desktop budgets require frame pacing as well as average throughput", () => {
  for (const target of [60, 120]) {
    const sample = {
      fps: (target * 59) / 60,
      p95: 1050 / target,
      low1: (target * 5) / 6,
      latePct: 0.99,
    };
    expect(withinBudget(sample, target)).toBe(true);
    for (const bad of [
      { fps: sample.fps - 0.1 },
      { p95: sample.p95 + 0.1 },
      { low1: sample.low1 - 0.1 },
      { latePct: 1 },
    ])
      expect(withinBudget({ ...sample, ...bad }, target)).toBe(false);
  }
});

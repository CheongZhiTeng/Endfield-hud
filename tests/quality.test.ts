import { expect, test } from "vitest";
import { adaptiveQuality } from "../src/hud/quality";

test("automatic quality prefers appearance and recovers one tier at a time", () => {
  const sample = adaptiveQuality();
  const run = (n: number, fps: number) => Array.from({ length: n }, () => sample(fps));
  expect(run(2, 15)).toEqual([0, 0]);
  expect(sample(24)).toBe(0);
  expect(run(3, 23)).toEqual([0, 0, 1]);
  expect(run(4, 18)).toEqual([1, 1, 1, 1]);
  expect(run(3, 17)).toEqual([1, 1, 2]);
  expect(run(7, 60).at(-1)).toBe(2);
  expect(sample(40)).toBe(2);
  expect(run(8, 50).at(-1)).toBe(1);
  expect(run(8, 50).at(-1)).toBe(0);
});

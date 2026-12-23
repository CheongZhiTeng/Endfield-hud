import { expect, test } from "vitest";
import { followWeight, sharedDial } from "../src/hud/quality";

test("automatic groups mobile artwork and high keeps independent layers", () => {
  expect(sharedDial("auto", true)).toBe(true);
  expect(sharedDial("auto", false)).toBe(false);
  expect(sharedDial("high", true)).toBe(false);
  expect(sharedDial("low", false)).toBe(true);
});
test("camera responds faster to large moves and interpolates at native refresh", () => {
  expect(followWeight(8, 1, 70)).toBeGreaterThan(followWeight(8, 0.05, 70));
  expect(followWeight(8, 1, 70)).toBeLessThan(followWeight(8, 1, 0));
  for (const hz of [60, 120, 144, 240]) {
    const step = followWeight(1000 / hz, 1, 70);
    expect(1 - (1 - step) ** (hz / 6)).toBeCloseTo(followWeight(1000 / 6, 1, 70), 8);
  }
  expect(followWeight(-1, 1, 0)).toBe(0);
  expect(followWeight(500, 1, 0)).toBeLessThanOrEqual(1);
});

import { frameStats } from "../src/hud/frameMonitor";

test("monitor reports actual intervals independently of the target", () => {
  expect(frameStats([8, 8, 8, 16], 120)).toEqual({ fps: 100, p95: 16, missed: 1 });
  expect(frameStats([8, 8, 8, 16], 60)).toEqual({ fps: 100, p95: 16, missed: 0 });
  expect(frameStats([8, 8, 8, 8], 120).fps).toBe(125);
});

import { surveyPhase } from "../src/hud/frames";

test("terrain follows the alternating CSS timeline", () => {
  for (const [time, value] of [
    [0, 0],
    [12000, 0.5],
    [24000, 1],
    [36000, 0.5],
    [48000, 0],
  ] as const)
    expect(surveyPhase(time)).toBeCloseTo(value, 6);
  expect(surveyPhase(6000)).toBeCloseTo(0.129162, 5);
});

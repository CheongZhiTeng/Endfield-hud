import { expect, test } from "vitest";
import { axis, gravity, localAxes } from "../src/hud/orientation";

test("touch and sensor coordinates follow the rotated stage", () => {
  expect(localAxes(0.2, 0.7, 90)).toEqual([0.7, -0.2]);
  expect(localAxes(0.2, 0.7, -90)).toEqual([-0.7, 0.2]);
  expect(localAxes(0.2, 0.7, 180)).toEqual([-0.2, -0.7]);
  expect(localAxes(0.2, 0.7, 360)).toEqual([0.2, 0.7]);
});
test("tilt filters hand tremor, caps travel and crosses 180 degrees", () => {
  expect(axis(0.012, 60)).toBe(0);
  expect(axis(-0.9, 60)).toBe(-1);
  expect(axis(0.1, 100)).toBeGreaterThan(axis(0.1, 20));
  expect(Math.abs(gravity(179.9, 0)[1] - gravity(-179.9, 0)[1])).toBeLessThan(0.01);
});

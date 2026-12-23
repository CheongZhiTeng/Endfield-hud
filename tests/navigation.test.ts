import { describe, expect, it } from "vitest";
import { nextIndex, reveal, wheelPixels } from "../src/navigation/input";
import { fitStage, geometry, pairAt, sample } from "../src/navigation/layout";
import { ScrollMotion, touchVelocity } from "../src/navigation/motion";

it("preserves touch momentum across different sampling rates", () => {
  for (const rate of [60, 120, 240]) {
    let velocity = 0;
    for (let i = 0; i < rate / 15; i++) velocity = touchVelocity(velocity, -900 / rate, 1 / rate);
    expect(velocity).toBeCloseTo(-900 * (1 - 0.35 ** 4), 8);
  }
  expect(Number.isFinite(touchVelocity(0, 4, 0))).toBe(true);
});

const metrics = { step: 54, scale: 2, viewport: 540, depths: [3, 4, 5, 6, 7, 8, 9] };
const items = Array.from({ length: 100 }, (_, i) => ({ id: String(i), label: "Fixture" }));
describe("DesktopNavigationLayout", () => {
  it.each([0, 1, 9, 27, 100])("pools %i entries without a phantom last tile", (count) => {
    const entries = items.slice(0, count);
    const layout = geometry(count, metrics);
    expect(layout.rows).toBe(Math.ceil(count / 2));
    for (const position of [1, 0.75, 0.5, 0.25, 0]) {
      const tiles = sample(entries, layout, position);
      expect(tiles.length).toBeLessThanOrEqual(14);
      expect(new Set(tiles.map((t) => t.entry.id)).size).toBe(tiles.length);
      for (const tile of tiles) {
        expect(tile.depth).toBe(metrics.depths[tile.row % 7]);
        expect(tile.entry).toBe(entries[2 * tile.row + tile.column]);
      }
    }
    expect(sample(entries, layout, 0).at(-1)?.entry).toBe(entries.at(-1));
  });
  it("retains identity on reordering and one overscan row before the viewport", () => {
    const layout = geometry(100, metrics);
    const reversed = items.toReversed();
    expect(sample(reversed, layout, 0.5)[0]?.entry).toBe(items[57]);
    expect(sample(items, layout, Number.NaN)[0]?.entry).toBe(items[0]);
    expect(sample(items, layout, 0).at(-1)?.visible).toBe(true);
  });
  it("rejects invalid scales and undersized pools", () => {
    expect(() => geometry(5, { ...metrics, scale: 0 })).toThrow();
    expect(() => geometry(20, { ...metrics, depths: [1] })).toThrow();
  });
  it("fits the active strip and preserves pair separation and angles", () => {
    expect(fitStage(1536, 960)).toEqual({ scale: 1, left: 0, top: -96 });
    expect(fitStage(1920, 1080).left).toBe(96);
    for (const [i, [x, y]] of [
      [1336, 366],
      [1395, 466],
      [1406, 573],
      [1385, 688],
      [1336, 810],
    ].entries()) {
      const l = pairAt(i, 0),
        r = pairAt(i, 1);
      expect((l.x + r.x) / 2).toBeCloseTo(x as number);
      expect((l.y + r.y) / 2).toBeCloseTo(y as number);
      expect(Math.hypot(r.x - l.x, r.y - l.y)).toBeCloseTo(120);
      expect(pairAt(i - 0.000001, 0).angle).toBeCloseTo(pairAt(i + 0.000001, 0).angle, 4);
    }
  });
});
describe("DesktopScrollMotion", () => {
  it("matches windows/tests/motion_tests.cpp reference samples including velocity", () => {
    const spring = new ScrollMotion();
    spring.scroll(-0.5, 100, 0);
    expect(spring.advance(0.05)).toBeCloseTo(0.8552733733030645, 12);
    expect(spring.advance(0.15)).toBeCloseTo(0.49447024824534547, 12);
    expect(spring.advance(0.2)).toBeCloseTo(0.45088625126458476, 12);
    spring.scroll(-0.2, 100, 0.2);
    expect(spring.advance(1.2)).toBe(0.3);
    expect(spring.animating).toBe(false);
  });
  it("limits overscroll and recovers after pointer release", () => {
    const spring = new ScrollMotion();
    spring.drag(100, 1000, 0);
    expect(spring.position).toBeGreaterThan(1);
    expect(spring.position).toBeLessThan(1.24);
    spring.release(0.1);
    expect(spring.advance(5)).toBe(1);
    spring.scroll(-100, 1000, 6, true);
    expect(spring.position).toBe(0);
    expect(spring.canScroll(1)).toBe(false);
    spring.scroll(1, 0, 7);
    expect(spring.position).toBe(0);
  });
  it("normalizes browser input and navigates odd lists", () => {
    expect([0, 1, 2].map((mode) => wheelPixels(2, mode, 500))).toEqual([2, 32, 1000]);
    expect(nextIndex("ArrowRight", 26, 27)).toBe(26);
    expect(nextIndex("ArrowDown", 24, 27)).toBe(26);
    expect(reveal(26, 0, 108, 540)).toBe(972);
  });
});

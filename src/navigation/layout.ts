// Translated from DesktopNavigationLayout (see public/EndfieldHUD-LICENSE.txt).
export interface Entry {
  id: string;
  label: string;
}

export interface Metrics {
  step: number;
  viewport: number;
  scale: number;
  // Depth of each physical row, retained when reassigned.
  depths: readonly number[];
}

export function geometry(count: number, metrics: Metrics) {
  const { step, viewport, scale, depths } = metrics;
  const pitch = step * scale;
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    ![step, viewport, scale, pitch].every((n) => Number.isFinite(n) && n > 0) ||
    depths.length < Math.ceil(viewport / pitch) + 2 ||
    !depths.every(Number.isFinite)
  ) {
    throw new RangeError("Invalid navigation geometry or insufficient row pool");
  }
  const rows = Math.ceil(count / 2);
  const height = Math.max(viewport, rows * pitch);
  return { rows, pitch, viewport, depths, height, hidden: height - viewport };
}

export function sample(
  entries: readonly Entry[],
  layout: ReturnType<typeof geometry>,
  position: number,
) {
  const { rows, pitch, hidden, depths, viewport } = layout;
  const bounded = Number.isFinite(position) ? Math.min(1, Math.max(0, position)) : 1;
  const offset = (1 - bounded) * hidden;
  const rebound = Number.isFinite(position) ? (position - bounded) * hidden : 0;
  const first = Math.min(
    Math.max(0, rows - depths.length),
    Math.max(0, Math.floor(offset / pitch) - 1),
  );
  const tiles = [];
  for (let row = first; row < Math.min(rows, first + depths.length); row++) {
    const slot = row % depths.length;
    const y = (row + 0.5) * pitch - offset + rebound;
    for (let column = 0; column < 2; column++) {
      const index = row * 2 + column;
      const entry = entries[index];
      if (entry)
        tiles.push({
          entry,
          index,
          row,
          column,
          slot,
          y,
          depth: depths[slot] as number,
          visible: y >= 0 && y < viewport,
        });
    }
  }
  return tiles;
}

// Right-hand pair midpoints in the report's original 1536 × 1152 image space.
// Cubic Hermite interpolation keeps the tile angle continuous across the five anchors.
const centres = [
  [1336, 366],
  [1395, 466],
  [1406, 573],
  [1385, 688],
  [1336, 810],
] as const;
function coefficients(axis: 0 | 1, i: number) {
  const start = centres[i],
    end = centres[i + 1];
  if (!start || !end) throw new RangeError("Invalid row");
  const before = centres[i - 1],
    after = centres[i + 2];
  const delta = end[axis] - start[axis];
  const a = before ? (end[axis] - before[axis]) / 2 : delta;
  const b = after ? (after[axis] - start[axis]) / 2 : delta;
  const quadratic = 3 * delta - 2 * a - b;
  const cubic = a + b - 2 * delta;
  return { start: start[axis], end: end[axis], a, b, quadratic, cubic };
}
const curves = ([0, 1] as const).map((axis) =>
  centres.slice(1).map((_, i) => coefficients(axis, i)),
);
function curve(axis: 0 | 1, row: number) {
  const i = Math.min(centres.length - 2, Math.max(0, Math.floor(row)));
  const segment = curves[axis]?.[i];
  if (!segment) throw new RangeError("Invalid row");
  const { start, end, a, b, quadratic, cubic } = segment;
  const t = row - i;
  if (t < 0) return { value: start + a * t, slope: a };
  if (t > 1) return { value: end + b * (t - 1), slope: b };
  return {
    value: start + t * (a + t * (quadratic + t * cubic)),
    slope: a + t * (2 * quadratic + 3 * t * cubic),
  };
}

export function rowCenterX(row: number) {
  return curve(0, row).value;
}

export function pairAt(row: number, column: number) {
  const x = curve(0, row),
    y = curve(1, row);
  const distance = column === 0 ? -60 : 60;
  const angle = -Math.atan2(x.slope, y.slope);
  return {
    x: x.value + distance * Math.cos(angle),
    y: y.value + distance * Math.sin(angle),
    angle,
  };
}

export function fitStage(width: number, height: number) {
  const scale = Math.min(width / 1536, height / 960);
  return { scale, left: (width - 1536 * scale) / 2, top: (height - 960 * scale) / 2 - 96 * scale };
}

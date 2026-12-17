import { pairAt } from "../navigation/layout";

type Point = readonly [number, number];
export type Corners = readonly [Point, Point, Point, Point];

// Pixel coordinates include the 96px letterbox above the report's active strip.
export const primaryCorners: readonly Corners[] = [
  [
    [199, 279],
    [394, 271],
    [319, 392],
    [126, 401],
  ],
  [
    [131, 410],
    [312, 402],
    [268, 525],
    [81, 534],
  ],
  [
    [79, 544],
    [265, 535],
    [269, 672],
    [62, 683],
  ],
  [
    [68, 694],
    [276, 683],
    [316, 793],
    [91, 805],
  ],
];

export function menuCorners(row: number, column: number, compact: boolean): Corners {
  function edge(t: number): [Point, Point] {
    const left = pairAt(t, 0),
      right = pairAt(t, 1);
    // Soften the tangential skew for wider, upright two-line labels.
    const midX = (left.x + right.x) / 2;
    const centre = 1370 + (midX - 1370) * 0.72 + (column ? 65 : -65);
    const midY = compact ? 369 + t * 114 : (left.y + right.y) / 2;
    const height = midY - (column ? 3 : -3);
    return [
      [centre - 61, height + 2.8],
      [centre + 61, height - 2.8],
    ];
  }
  const [tl, tr] = edge(row - 0.46);
  const [bl, br] = edge(row + 0.46);
  return [
    [tl[0] - 1110, tl[1] - 310],
    [tr[0] - 1110, tr[1] - 310],
    [br[0] - 1110, br[1] - 310],
    [bl[0] - 1110, bl[1] - 310],
  ];
}

// Homography from a local rectangle to a convex quadrilateral. Only the
// button surface is projected. Its sibling caption remains legible.
export function project(corners: Corners, width: number, height: number) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dy1 = y1 - y2,
    dy2 = y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1;
  if (!det || width <= 0 || height <= 0) throw new RangeError("Invalid projection");
  const sx = x0 - x1 + x2 - x3,
    sy = y0 - y1 + y2 - y3;
  const g = (sx * dy2 - sy * dx2) / det,
    h = (sy * dx1 - sx * dy1) / det;
  const matrix = [
    (x1 - x0 + g * x1) / width,
    (y1 - y0 + g * y1) / width,
    0,
    g / width,
    (x3 - x0 + h * x3) / height,
    (y3 - y0 + h * y3) / height,
    0,
    h / height,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ];
  return {
    transform: `matrix3d(${matrix.join(",")})`,
    x: (x0 + x1 + x2 + x3) / 4,
    y: (y0 + y1 + y2 + y3) / 4,
  };
}

import { memo, useEffect, useRef } from "react";
import { MaskViewer } from "./MaskViewer";

function terrain(x: number, y: number) {
  const { sin, cos } = Math;
  const u =
    x + 0.044 * sin(y * 11 + x * 6) + 0.012 * sin(x * 25 - y * 18) + 0.003 * sin(y * 65 + x * 45);
  const v =
    y + 0.052 * cos(x * 12 + y * 5) + 0.013 * cos(y * 31 + x * 15) + 0.002 * sin(x * 87 + y * 51);
  return (
    sin(u * 8 + v * 5) +
    0.8 * cos(v * 11 - u * 2) +
    0.34 * sin(u * 18 + v * 14) +
    0.17 * cos(v * 26 - u * 23)
  );
}

// Draw the contour field once at double density, independent of animation.
function drawField(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const n = canvas.width;
  const image = ctx.createImageData(n, n);
  const { min, max } = Math;
  // Sample the low-frequency terrain once per cell. Normalize stroke width
  // by its local gradient so flat regions do not turn into bright patches.
  const cell = 6;
  const size = n / cell + 1;
  const grid = Array.from({ length: size }, (_, row) =>
    Float32Array.from({ length: size }, (_, col) =>
      terrain((col * cell) / n - 0.5, (row * cell) / n - 0.5),
    ),
  );
  let seed = 17;
  for (let iy = 0; iy < n; iy++) {
    const y = iy / n - 0.5;
    for (let ix = 0; ix < n; ix++) {
      const x = ix / n - 0.5;
      const radius = Math.sqrt(x * x + y * y);
      if (radius > 0.5) continue;
      const gx = ix / cell,
        gy = iy / cell;
      const col = Math.floor(gx),
        row = Math.floor(gy);
      const fx = gx - col,
        fy = gy - row;
      const top = grid[row] as Float32Array;
      const bottom = grid[row + 1] as Float32Array;
      const a = top[col] as number,
        b = top[col + 1] as number;
      const c = bottom[col] as number,
        d = bottom[col + 1] as number;
      const dx = (b - a) * (1 - fy) + (d - c) * fy;
      const dy = (c - a) * (1 - fx) + (d - b) * fx;
      const height = a + (c - a) * fy + fx * dx;
      const gradient = Math.sqrt(dx * dx + dy * dy) / cell;
      const level = height * 5;
      const line = max(0, 1 - Math.abs(level - Math.round(level)) / max(0.0001, gradient * 7.2));
      const edge = min(1, max(0, (radius - 0.39) * 10));
      const contour = (Math.round(level) % 5 === 0 ? 62 : 32) * line * min(1, radius * 4);
      seed = (1664525 * seed + 1013904223) >>> 0;
      const noise = (seed / 4294967296 - 0.5) * 11;
      const light =
        38 + 14 * radius + height * 2 - 13 * x - 10 * y + noise + contour - 30 * edge * edge;
      const i = (iy * n + ix) * 4;
      image.data[i] = light;
      image.data[i + 1] = light + 3;
      image.data[i + 2] = light + 4;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

const ticks = Array.from({ length: 240 }, (_, i) => i * 1.5);
const markers = [-72, -38, 9, 53, 113, 161, 204, 231];
const sectors: readonly [number, number][] = [
  [-167, 39],
  [-124, 20],
  [-69, 26],
  [-37, 24],
  [-10, 38],
  [36, 8],
  [110, 37],
  [150, 33],
];
function arc(start: number, length: number, r: number) {
  const point = (deg: number) =>
    [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)].join(" ");
  return `M${point(start)} A${r} ${r} 0 0 1 ${point(start + length)}`;
}

export const Instrument = memo(function Instrument() {
  const field = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (field.current) drawField(field.current);
  }, []);
  return (
    <div className="instrument">
      <div className="housing" />
      <canvas ref={field} width={1500} height={1500} />
      <svg aria-hidden="true" viewBox="-500 -500 1000 1000" fill="none" className="bezel">
        <defs>
          <pattern id="dots" width="38" height="38" patternUnits="userSpaceOnUse">
            <circle r="1.45" cx="19" cy="19" fill="#eff2ed" opacity=".44" />
          </pattern>
          <linearGradient id="metal" x1="0" x2=".8" y1=".1" y2=".7">
            <stop stopColor="#aaa9a3" />
            <stop offset=".34" stopColor="#343437" />
            <stop offset=".66" stopColor="#151617" />
            <stop offset="1" stopColor="#85867f" />
          </linearGradient>
        </defs>
        <circle r="391" fill="url(#dots)" />
        <g stroke="#f3f3e9">
          <circle r="383" opacity=".23" />
          <circle r="346" opacity=".18" strokeDasharray="2 6" />
          <circle r="281" opacity=".14" />
          <circle r="201" opacity=".2" strokeDasharray="2 7" />
          <path d="M-375 0H375M0 -375V375" strokeDasharray="8 6" opacity=".22" />
          <path d="M-259 -259L259 259M-259 259L259 -259" opacity=".09" />
          <circle r="396" stroke="url(#metal)" strokeWidth="7" />
          <circle r="408" opacity=".35" />
          <circle r="436" opacity=".25" />
          <circle r="457" opacity=".14" />
          <circle r="485" opacity=".14" />
          <circle r="494" opacity=".2" strokeDasharray="1 7" strokeWidth="4" />
          {ticks.map((deg) => (
            <path
              key={deg}
              d={deg % 15 === 0 ? "M368 0H383" : deg % 7.5 === 0 ? "M374 0H383" : "M379 0H383"}
              transform={`rotate(${deg})`}
              opacity={deg % 15 === 0 ? ".8" : ".39"}
              strokeWidth={deg % 15 === 0 ? 2 : 1.2}
            />
          ))}
          {sectors.map(([start, length]) => (
            <path key={start} d={arc(start, length, 433)} strokeWidth="6" />
          ))}
          {markers.map((deg) => (
            <g key={deg} transform={`rotate(${deg})`}>
              <path d="M446 0H498" opacity=".33" />
              <path d="M457 -6V6" opacity=".5" />
              <circle cx="485" r="4" fill="#191a1a" stroke="#e3ca60" strokeWidth="1.5" />
            </g>
          ))}
        </g>
        <g stroke="#ffde38">
          <path d={arc(-122, 91, 401)} strokeWidth="2" opacity=".68" />
          <path d={arc(-177, 38, 401)} strokeWidth="3" opacity=".6" />
          <path d={arc(11, 62, 401)} strokeWidth="2" opacity=".42" />
          <path d={arc(69, 38, 434)} strokeWidth="3" />
          <path d={arc(-111, 25, 433)} strokeWidth="6" />
          <path d={arc(53, 22, 457)} strokeWidth="2" strokeDasharray="3 4" />
          {[-52, 8, 199].map((deg) => (
            <path
              key={deg}
              transform={`rotate(${deg})`}
              d="M422 0L449 -14V14Z"
              strokeWidth="2.5"
              fill="#17191a"
            />
          ))}
          <path d="M-11 -383H11L0 -368Z" fill="#ffde38" />
        </g>
        <g stroke="#fbfbfb" opacity=".55">
          <path d={arc(-35, 78, 110)} strokeWidth="2" />
          <path d={arc(144, 77, 110)} strokeWidth="2" />
          <path d={arc(-80, 38, 327)} strokeDasharray="2 5" strokeWidth="8" />
          <path d={arc(111, 31, 327)} strokeDasharray="2 5" strokeWidth="8" />
        </g>
      </svg>
      <MaskViewer />
    </div>
  );
});

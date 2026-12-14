import { memo } from "react";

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
  return (
    <div className="instrument" aria-hidden="true">
      <div className="housing" />
      <div className="dial-face" />
      <svg aria-hidden="true" viewBox="-500 -500 1000 1000" fill="none" className="bezel">
        <defs>
          <linearGradient id="metal" x1="0" x2=".8" y1=".1" y2=".7">
            <stop stopColor="#aaa9a3" />
            <stop offset=".34" stopColor="#343437" />
            <stop offset=".66" stopColor="#151617" />
            <stop offset="1" stopColor="#85867f" />
          </linearGradient>
        </defs>
        <g stroke="#f3f3e9">
          <circle r="383" opacity=".23" />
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
      </svg>
    </div>
  );
});

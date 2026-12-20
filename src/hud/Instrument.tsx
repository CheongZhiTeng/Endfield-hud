import { type CSSProperties, memo } from "react";

const ticks = Array.from({ length: 60 }, (_, i) => i * 6);
const markers = [-40, 50, 135, 216];
const sectors: readonly [number, number][] = [
  [-173, 44],
  [-126, 9],
  [-47, 29],
  [-15, 46],
  [33, 10],
  [135, 40],
  [178, 6],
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
      <div className="dial-face">
        <svg aria-hidden="true" className="terrain" viewBox="-400 -400 800 800" fill="none">
          <defs>
            <path
              id="isoline"
              d="M-246 -122Q-148 -121 -128 -159T-36 -211Q39 -241 80 -172T209 -89Q256 -66 210 18T159 92Q77 105 76 170T1 219Q-110 210 -123 137T-176 75Q-248 47 -246 -122Z"
            />
          </defs>
          {[-345, 365].map((x, i) => (
            <g
              key={x}
              transform={`translate(${x} ${i ? -140 : 120}) rotate(${i ? 28 : -15})`}
              stroke="currentColor"
            >
              {Array.from({ length: 15 }, (_, k) => (
                <use
                  key={String(k)}
                  href="#isoline"
                  transform={`scale(${0.24 + k * 0.091}) rotate(${k * 1.4})`}
                  strokeWidth={k % 5 === 0 ? 2.4 : 1}
                />
              ))}
            </g>
          ))}
          <path
            d="M-400 -77H400M-400 188H400M-261 -400V400M252 -400V400"
            stroke="#ddd"
            opacity=".5"
            strokeDasharray="3 6"
          />
          {[-261, 252].map((x) => (
            <path
              key={x}
              d="M-12 -77H12M0 -89V-65M-12 188H12M0 176V200"
              transform={`translate(${x} 0)`}
              stroke="#fff"
              strokeWidth="3"
            />
          ))}
        </svg>
        <div className="glint" />
      </div>
      <svg aria-hidden="true" viewBox="0 0 1000 1000" fill="none" className="bezel">
        <g transform="translate(500 500)">
          <g stroke="#efeee8">
            <circle r="423" stroke="#08090d" strokeWidth="34" />
            <circle r="427" stroke="#8c8f91" opacity=".26" strokeWidth="9" strokeDasharray="1 7" />
            <circle
              r="451"
              stroke="#e6e1c9"
              strokeDasharray="108 4 60 92"
              opacity=".29"
              strokeWidth="2"
            />
            <circle r="396" stroke="#000" strokeWidth="6" />
            <circle r="401" stroke="#d5b44c" opacity=".54" />
            <circle r="416" opacity=".13" />
            <circle r="454" stroke="#070809" strokeWidth="18" opacity=".65" />
            <circle r="465" stroke="#d1b868" opacity=".23" />
            <circle r="440" opacity=".16" />
            <circle r="485" opacity=".1" />
            <g className="tick-track">
              {ticks.map((deg) => (
                <path
                  key={deg}
                  style={{ "--tick": deg / 6 } as CSSProperties}
                  d={deg % 30 === 0 ? "M402 0H412" : "M402 0H406"}
                  transform={`rotate(${deg})`}
                  opacity={deg % 30 === 0 ? ".5" : ".2"}
                  stroke="#f8cf50"
                  strokeWidth="1.5"
                />
              ))}
            </g>
            <g className="segments">
              {sectors.map(([start, length]) => (
                <path key={start} d={arc(start, length, 433)} strokeWidth="10" opacity=".97" />
              ))}
            </g>
            {markers.map((deg) => (
              <g key={deg} transform={`rotate(${deg})`}>
                <path d="M446 0H498" opacity=".33" />
                <path d="M457 -6V6" opacity=".5" />
                <circle cx="485" r="4" fill="#191a1a" stroke="#e3ca60" strokeWidth="1.5" />
              </g>
            ))}
          </g>
          <g stroke="#f6dd76">
            <path d={arc(-137, 22, 462)} strokeWidth="6" strokeDasharray="1 4" opacity=".66" />
            <path d={arc(130, 12, 448)} strokeWidth="10" strokeDasharray="1 5" opacity=".52" />
            <path d={arc(-52, 11, 473)} strokeWidth="3" strokeDasharray="2 7" />
            <path d={arc(-96, 12, 448)} strokeWidth="2" />
            <path d="M-104 -418H-63L-33 -401H33L63 -418H104" opacity=".55" />

            <path d={arc(-89, 58, 485)} opacity=".54" strokeWidth="1.5" />
            <path d={arc(-134, 39, 455)} opacity=".52" strokeWidth="1.5" />
            <path d={arc(25, 16, 444)} strokeWidth="2" />
            <path d="M-43 -424H-17L0 -407L17 -424H43" strokeWidth="2" />
            <path d="M0 -435L9 -426L0 -417L-9 -426Z" fill="#ffbe27" strokeWidth="2" />
            <path d={arc(-122, 91, 401)} strokeWidth="2" opacity=".68" />
            <path d={arc(-177, 38, 401)} strokeWidth="3" opacity=".6" />
            <path d={arc(11, 62, 401)} strokeWidth="2" opacity=".42" />
            <path d={arc(52, 72, 435)} strokeWidth="2" opacity=".45" />
            <path d={arc(53, 22, 457)} strokeWidth="2" strokeDasharray="3 4" />
            <g className="scanner">
              <path d={arc(0, 26, 433)} stroke="#fffad1" strokeWidth="4" />
              <path d={arc(0, 6, 433)} stroke="#fff" strokeWidth="8" />
            </g>
            <g className="bearing">
              <path d={arc(-6, 12, 417)} strokeWidth="4" />
              <path d="M401 0L427 -13V13Z" fill="#ffeb49" />
            </g>
            <g className="orbit">
              {[-53, 8, 202].map((deg) => (
                <path
                  key={deg}
                  transform={`rotate(${deg})`}
                  d="M416 0L452 -18V18Z"
                  strokeWidth="2.5"
                  fill="#191915bb"
                />
              ))}
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
});

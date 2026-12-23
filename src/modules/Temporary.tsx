import { useEffect, useState } from "react";
import { useText } from "../hud/locale";
import { clickTone } from "../hud/sound";
import { calculate } from "./math";
import { useTools } from "./runtime";
export function Calculator() {
  const [text, set] = useState(""),
    [bad, fail] = useState(false);
  const t = useText();
  function input(key: string) {
    fail(false);
    if (key === "=") {
      try {
        set(String(calculate(text)));
      } catch {
        fail(true);
      }
    } else set(key === "C" ? "" : key === "⌫" ? text.slice(0, -1) : (text + key).slice(0, 160));
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        input("=");
      }}
    >
      <input
        className="expression"
        type="text"
        maxLength={160}
        aria-label={t("Expression")}
        placeholder="0"
        value={text}
        onChange={(e) => {
          fail(false);
          set(e.target.value);
        }}
      />
      {bad && <div role="alert">{t("Invalid expression")}</div>}
      <div className="keypad">
        {Array.from("C()%⌫789÷×456−+123.0").map((k) => (
          <button key={k} type="button" onClick={() => input(k)}>
            {k}
          </button>
        ))}
        <button className="action wide" type="submit">
          =
        </button>
      </div>
    </form>
  );
}
export function Timer() {
  const { timer, setTimer, volume } = useTools();
  const t = useText();
  const { duration, end } = timer;
  const [now, clock] = useState(Date.now);
  useEffect(() => {
    if (!end) return;
    let handle = 0;
    function tick() {
      clearTimeout(handle);
      const time = Date.now();
      clock(time);
      if (end > time && !document.hidden)
        handle = window.setTimeout(tick, (end - time) % 1000 || 1000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(handle);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [end]);
  const seconds = end
    ? Math.max(0, Math.min(timer.seconds, Math.ceil((end - now) / 1000)))
    : timer.seconds;
  const [minutes, setMinutes] = useState(String(duration / 60));
  const valid = Number.isInteger(Number(minutes)) && Number(minutes) >= 1 && Number(minutes) <= 180;
  function reset(n: number) {
    setMinutes(String(n));
    setTimer({ duration: n * 60, seconds: n * 60, end: 0 });
  }
  return (
    <div className="timer">
      <div className="countdown">
        <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <circle cx="50" cy="50" r="46" stroke="#fff3" strokeWidth="3" />
          <circle
            cx="50"
            cy="50"
            r="46"
            stroke="var(--highlight)"
            strokeWidth="3"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - seconds / duration}
            transform="rotate(-90 50 50)"
          />
          <circle
            cx="50"
            cy="50"
            r="41"
            stroke="#fff8"
            strokeWidth="2"
            pathLength="60"
            strokeDasharray=".1 .9"
          />
        </svg>
        <strong>
          {String(Math.floor(seconds / 60)).padStart(2, "0")}:
          {String(seconds % 60).padStart(2, "0")}
        </strong>
      </div>
      <progress value={duration - seconds} max={duration} />
      <div className="hint">
        {t(!seconds ? "Time is up" : volume ? "Sound effects" : "Sound off")}
      </div>
      <div className="bar">
        <button
          type="button"
          className="action"
          disabled={!valid && !end}
          onClick={() => {
            if (end)
              setTimer({
                ...timer,
                end: 0,
                seconds: Math.max(0, Math.ceil((end - Date.now()) / 1000)),
              });
            else {
              if (volume) clickTone(volume);
              const left = seconds || duration;
              setTimer({ ...timer, seconds: left, end: Date.now() + left * 1000 });
            }
          }}
        >
          {t(end ? "Pause" : seconds && seconds < duration ? "Resume" : "Start")}
        </button>
        <button type="button" onClick={() => reset(duration / 60)}>
          {t("Reset")}
        </button>
      </div>
      <div className="bar">
        {[5, 15, 25, 50].map((n) => (
          <button
            type="button"
            key={n}
            disabled={!!end}
            aria-pressed={duration === n * 60}
            onClick={() => reset(n)}
          >
            {n}m
          </button>
        ))}
      </div>
      <label>
        {t("Minutes")}
        <input
          type="number"
          min="1"
          max="180"
          disabled={!!end}
          value={minutes}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            setMinutes(e.target.value);
            if (Number.isInteger(n) && n >= 1 && n <= 180) reset(n);
          }}
        />
      </label>
    </div>
  );
}

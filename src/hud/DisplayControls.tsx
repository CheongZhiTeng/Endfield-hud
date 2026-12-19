import { useEffect, useRef, useState } from "react";
import { type Display, decodeWallpaper, defaults, useObjectUrl } from "./display";

import { requestSensor, supported } from "./orientation";

export function DisplayControls({
  calibrate,
  value,
  change,
  busy,
  setBusy,
}: {
  calibrate: () => void;
  value: Display;
  change: (next: Display) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const src = useObjectUrl(value.wallpaper);
  async function select(file: File) {
    setBusy(true);
    setFailed(false);
    try {
      const wallpaper = await decodeWallpaper(file);
      if (active.current) change({ ...value, wallpaper });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="display-controls" disabled={busy}>
      <legend>Local wallpaper</legend>
      <div className="wallpaper-controls">
        {src && <img src={src} alt="Wallpaper preview" />}
        <div>
          <input
            type="file"
            aria-label="Choose wallpaper"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void select(file);
              e.target.value = "";
            }}
          />
          {value.wallpaper && (
            <button type="button" onClick={() => change({ ...value, wallpaper: undefined })}>
              Remove wallpaper
            </button>
          )}
        </div>
      </div>
      <p className="help" role={failed ? "alert" : undefined}>
        {failed ? "Image rejected. " : ""}JPEG, PNG or WebP · Up to 12 MB · Stored in this browser
      </p>
      {(
        [
          ["brightness", "Background brightness", 100],
          ["blur", "Background blur", 20],
          ["smoothing", "Camera smoothing", 100],
          ["sensitivity", "Gyro sensitivity", 100],
          ["animation", "Animation intensity", 100],
          ["perspective", "Perspective intensity", 100],
          ["parallax", "Parallax intensity", 100],
        ] as const
      ).map(([key, label, max]) => (
        <label key={key} className="slider">
          {label}
          <input
            type="range"
            aria-label={label}
            disabled={key === "blur" && !value.wallpaper}
            min="0"
            max={max}
            value={value[key]}
            onChange={(e) => change({ ...value, [key]: e.target.valueAsNumber })}
          />
          <span>
            {value[key]}
            {key === "blur" ? "px" : "%"}
          </span>
        </label>
      ))}
      {(
        [
          ["reflections", "Dynamic reflections"],
          ["ambient", "Ambient animation"],
          ["opening", "Opening animation"],
          ["reduceMotion", "Reduce motion"],
        ] as const
      ).map(([key, label]) => (
        <label key={key} className="motion">
          <input
            type="checkbox"
            checked={value[key]}
            onChange={(e) => change({ ...value, [key]: e.target.checked })}
          />
          {label}
        </label>
      ))}
      <label className="slider">
        Graphics quality
        <select
          value={value.quality}
          onChange={(e) => change({ ...value, quality: e.target.value as Display["quality"] })}
        >
          <option value="auto">Auto</option>
          <option value="high">High</option>
          <option value="low">Low</option>
        </select>
      </label>
      <div className="gyro-actions">
        <button
          type="button"
          disabled={!supported()}
          onClick={async () => {
            const sensor = value.sensor === "sensor" ? "touch" : await requestSensor();
            setStatus(sensor === "touch" ? "Touch control selected" : "Tilt enabled after Apply");
            change({ ...value, sensor });
          }}
        >
          {value.sensor === "sensor" ? "Use touch" : "Enable gyroscope"}
        </button>
        <button
          type="button"
          disabled={value.sensor !== "sensor"}
          onClick={() => {
            calibrate();
            setStatus("Hold still when closing settings to centre the HUD.");
          }}
        >
          Calibrate
        </button>
      </div>
      <p role="status">{supported() ? status : "Motion sensor unavailable. Use touch."}</p>
      <button
        className="restore"
        type="button"
        onClick={() => {
          change(defaults);
          setFailed(false);
        }}
      >
        Restore display defaults
      </button>
    </fieldset>
  );
}

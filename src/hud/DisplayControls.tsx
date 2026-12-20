import { useEffect, useRef, useState } from "react";
import { type Display, decodeWallpaper, defaults, useObjectUrl } from "./display";
import { useText } from "./locale";
import { requestSensor, supported } from "./orientation";
import { clickTone } from "./sound";

export function DisplayControls({
  motion,
  calibrate,
  value,
  change,
  busy,
  setBusy,
}: {
  motion: boolean;
  calibrate: () => void;
  value: Display;
  change: (next: Display) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const t = useText();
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
      {!motion && (
        <>
          <legend>{t("Local wallpaper")}</legend>
          <div className="wallpaper-controls">
            {src && <img src={src} alt="" />}
            <div>
              <input
                type="file"
                aria-label={t("Choose wallpaper")}
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void select(file);
                  e.target.value = "";
                }}
              />
              {value.wallpaper && (
                <button type="button" onClick={() => change({ ...value, wallpaper: undefined })}>
                  {t("Remove wallpaper")}
                </button>
              )}
            </div>
          </div>
          <p className="help" role={failed ? "alert" : undefined}>
            {failed ? t("Image rejected.") : ""}JPEG, PNG or WebP · ≤ 12 MB
          </p>
          <label className="slider">
            {t("Theme accent")}
            <input
              type="color"
              value={value.accent}
              onChange={(e) => change({ ...value, accent: e.target.value })}
            />
          </label>
        </>
      )}
      {(
        [
          ["zoom", "HUD scale", 120],
          ["opacity", "Panel opacity", 100],
          ["positionX", "Horizontal position", 100],
          ["positionY", "Vertical position", 100],
          ["brightness", "Background brightness", 100],
          ["blur", "Background blur", 20],
          ["smoothing", "Camera smoothing", 100],
          ["sensitivity", "Gyro sensitivity", 100],
          ["animation", "Animation intensity", 150],
          ["perspective", "Perspective intensity", 150],
          ["volume", "Volume", 100],
          ["parallax", "Parallax intensity", 100],
        ] as const
      )
        .filter((_, i) => !motion || i >= 6)
        .map(([key, label, max]) => (
          <label key={key} className="slider">
            {t(label)}
            <input
              type="range"
              aria-label={t(label)}
              disabled={key === "blur" && !value.wallpaper}
              min={key === "zoom" ? 80 : key === "opacity" ? 40 : 0}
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
          ["sound", "Sound effects"],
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
            onChange={(e) => {
              if (key === "sound" && e.target.checked) clickTone(value.volume);
              change({ ...value, [key]: e.target.checked });
            }}
          />
          {t(label)}
        </label>
      ))}
      <label className="slider">
        {t("Graphics quality")}
        <select
          value={value.quality}
          onChange={(e) => change({ ...value, quality: e.target.value as Display["quality"] })}
        >
          <option value="auto">{t("Automatic")}</option>
          <option value="high">{t("High")}</option>
          <option value="low">{t("Low")}</option>
        </select>
      </label>
      <div className="gyro-actions">
        <button
          type="button"
          disabled={!supported()}
          onClick={async () => {
            const sensor = value.sensor === "sensor" ? "touch" : await requestSensor();
            setStatus(
              sensor === "touch" ? t("Touch control selected") : t("Tilt enabled after Apply"),
            );
            change({ ...value, sensor });
          }}
        >
          {value.sensor === "sensor" ? t("Use touch") : t("Enable gyroscope")}
        </button>
        <button
          type="button"
          disabled={value.sensor !== "sensor"}
          onClick={() => {
            calibrate();
            setStatus(t("Hold still when closing settings to centre the HUD."));
          }}
        >
          {t("Calibrate")}
        </button>
      </div>
      <p role="status">{supported() ? status : t("Motion sensor unavailable. Use touch.")}</p>
      <button
        className="restore"
        type="button"
        onClick={() => {
          change(
            motion
              ? {
                  ...defaults,
                  wallpaper: value.wallpaper,
                  accent: value.accent,
                  zoom: value.zoom,
                  opacity: value.opacity,
                  positionX: value.positionX,
                  positionY: value.positionY,
                  brightness: value.brightness,
                  blur: value.blur,
                }
              : defaults,
          );
          setFailed(false);
        }}
      >
        {t(motion ? "Reset motion" : "Restore display defaults")}
      </button>
    </fieldset>
  );
}

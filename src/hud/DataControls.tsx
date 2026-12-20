import { useEffect, useState } from "react";
import { ModuleData } from "../modules/Services";
import { useText } from "./locale";
import { type Config, languages, parseBackup, portable, zones } from "./preferences";
import type { Preferences } from "./registry";

export function TimeControls({
  value,
  change,
  reset,
}: {
  value: Preferences;
  change: (p: Preferences) => void;
  reset: () => void;
}) {
  const t = useText();
  return (
    <>
      <label className="slider">
        {t("Language")}
        <select value={value.locale} onChange={(e) => change({ ...value, locale: e.target.value })}>
          {Object.entries(languages).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="slider">
        {t("Time zone")}
        <select value={value.zone} onChange={(e) => change({ ...value, zone: e.target.value })}>
          <option value="auto">{t("Automatic")}</option>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <label className="slider">
        {t("Date format")}
        <select value={value.date} onChange={(e) => change({ ...value, date: e.target.value })}>
          <option value="long">{t("Full date")}</option>
          <option value="short">{t("Short date")}</option>
          <option value="iso">YYYY-MM-DD</option>
        </select>
      </label>
      {(["seconds", "twelve"] as const).map((key) => (
        <label className="motion" key={key}>
          <input
            type="checkbox"
            checked={value[key]}
            onChange={(e) => change({ ...value, [key]: e.target.checked })}
          />
          {t(key === "seconds" ? "Show seconds" : "12-hour clock")}
        </label>
      ))}
      <button type="button" onClick={reset}>
        {t("Reset time and language")}
      </button>
    </>
  );
}
export function DataControls({
  current,
  change,
  reset,
}: {
  current: Config;
  change: (next: Config) => void;
  reset: () => void;
}) {
  const t = useText();
  const [usage, setUsage] = useState("—");
  const [pending, setPending] = useState<Config>();
  const [error, setError] = useState("");
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((v) => setUsage(`${((v.usage ?? 0) / 1048576).toFixed(2)} MB`))
      .catch(() => setUsage("—"));
  }, []);
  function download() {
    try {
      const file = new Blob([JSON.stringify(portable(current), null, 2)], {
        type: "application/json",
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = "endfield-settings.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setError("");
    } catch {
      setError(t("Invalid backup"));
    }
  }
  async function read(file: File) {
    setPending(undefined);
    try {
      if (file.size > 65536) throw Error();
      setPending(parseBackup(await file.text(), current));
      setError("");
    } catch {
      setError(t("Invalid backup"));
    }
  }
  function changes() {
    if (!pending) return "";
    const before = portable(current),
      after = portable(pending);
    return (
      (["settings", "appearance"] as const)
        .flatMap((group) =>
          Object.entries(after[group])
            .filter(
              ([key, v]) => JSON.stringify(v) !== JSON.stringify(Reflect.get(before[group], key)),
            )
            .map(([key, value]) => (typeof value === "object" ? key : `${key} → ${value}`)),
        )
        .join(" · ") || "—"
    );
  }
  return (
    <>
      <h3>
        {t("This browser")} / {usage}
      </h3>
      <p className="help">{t("Excludes links, images, sensor access and music.")}</p>
      <button type="button" onClick={download}>
        {t("Export JSON")}
      </button>
      <label className="backup">
        {t("Import JSON")}
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {pending && (
        <div className="diff">
          <h3>{t("Changes")}</h3>
          <p>{changes()}</p>
          <button
            type="button"
            onClick={() => {
              change(pending);
              setPending(undefined);
            }}
          >
            {t("Use preview")}
          </button>
        </div>
      )}
      <button
        className="restore"
        type="button"
        onClick={() => {
          if (confirm(t("Reset this draft?"))) {
            reset();
            setPending(undefined);
          }
        }}
      >
        {t("Reset all settings")}
      </button>
      <ModuleData />
    </>
  );
}

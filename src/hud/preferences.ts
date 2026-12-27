import { benchmarkSample } from "../hud/fixture";
import { type Display, defaults } from "./display";
import { destination, destinations, type Preferences, visibleModules } from "./registry";
export type Config = { profile: Preferences; display: Display };
export const languages = {
  "en-GB": "English",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  ja: "日本語",
};
export const zones = [
  ...new Set(["Asia/Kuala_Lumpur", "UTC", ...Intl.supportedValuesOf("timeZone")]),
];
function requireValid(condition: unknown): asserts condition {
  if (!condition) throw Error("Invalid configuration");
}
function keys(value: object, expected: string[]) {
  requireValid(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => expected.includes(k)),
  );
}
function validText(v: unknown, max: number, empty = false) {
  requireValid(
    typeof v === "string" &&
      v.length <= max &&
      (empty || v.trim()) &&
      !/[\u202a-\u202e\u2066-\u2069]/.test(v),
  );
}
function color(v: string) {
  requireValid(typeof v === "string" && /^#[a-f0-9]{6}$/i.test(v));
}
export function validateDisplay(d: Display) {
  keys(d, Object.keys(defaults));
  for (const [key, base] of Object.entries(defaults)) {
    const v = d[key as keyof Display];
    if (typeof base === "number") {
      const min = key === "zoom" ? 80 : key === "opacity" ? 40 : 0;
      const max =
        key === "zoom"
          ? 120
          : key === "blur"
            ? 20
            : ["animation", "perspective"].includes(key)
              ? 150
              : 100;
      requireValid(typeof v === "number" && Number.isInteger(v) && v >= min && v <= max);
    } else if (typeof base === "boolean") requireValid(typeof v === "boolean");
  }
  color(d.accent);
  requireValid(
    ["auto", "low", "high"].includes(d.quality) && ["ask", "touch", "sensor"].includes(d.sensor),
  );
  if (d.wallpaper !== undefined)
    requireValid(
      d.wallpaper instanceof Blob &&
        ["image/png", "image/webp", "image/jpeg"].includes(d.wallpaper.type),
    );
  return d;
}
export function validateProfile(p: Preferences) {
  keys(p, [
    "name",
    "avatar",
    "signature",
    "card",
    "trim",
    "labels",
    "locale",
    "zone",
    "twelve",
    "seconds",
    "date",
    "links",
    "modules",
    "reduceMotion",
  ]);
  validText(p.name, 24);
  validText(p.signature, 48, true);
  color(p.card);
  color(p.trim);
  requireValid(
    typeof p.locale === "string" &&
      Object.hasOwn(languages, p.locale) &&
      (p.zone === "auto" || zones.includes(p.zone)) &&
      ["long", "iso", "short"].includes(p.date),
  );
  requireValid([p.twelve, p.seconds, p.reduceMotion].every((x) => typeof x === "boolean"));
  if (p.avatar !== undefined)
    requireValid(
      typeof p.avatar === "string" &&
        p.avatar.length < 180000 &&
        /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(p.avatar),
    );
  const ids = destinations.map((d) => d.id);
  keys(p.links, ids);
  keys(p.labels, ids);
  for (const id of ids) {
    validText(p.labels[id], 20);
    requireValid(
      typeof p.links[id] === "string" &&
        ((id === "repos" && p.links[id] === "") || destination(p.links[id])),
    );
  }
  requireValid(Array.isArray(p.modules));
  for (const item of p.modules) {
    keys(item, ["enabled", "id"]);
    requireValid(typeof item.enabled === "boolean");
  }
  visibleModules(p.modules);
  return p;
}
// Keep the v1 object store so existing wallpapers survive the upgrade.
function transaction(write?: Config, sensor?: Display["sensor"]) {
  return new Promise<{ display?: Display; profile?: Preferences; version?: number }>(
    (resolve, reject) => {
      if (benchmarkSample) return reject(Error("Benchmark storage disabled"));
      const request = indexedDB.open("endfield-appearance", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("preferences");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error("Storage busy"));
      request.onsuccess = () => {
        const db = request.result;
        let tx: IDBTransaction | undefined;
        try {
          tx = db.transaction("preferences", write || sensor ? "readwrite" : "readonly");
          const store = tx.objectStore("preferences");
          const display = store.get("display"),
            profile = store.get("profile"),
            version = store.get("version");
          if (write) {
            store.put(write.display, "display");
            store.put(write.profile, "profile");
            store.put(2, "version");
          } else if (sensor) {
            display.onsuccess = () =>
              store.put({ ...defaults, ...display.result, sensor }, "display");
          }
          tx.oncomplete = () =>
            resolve({ profile: profile.result, display: display.result, version: version.result });
          tx.onabort = () => reject(tx?.error);
        } catch (error) {
          reject(error);
          tx?.abort();
        } finally {
          db.close();
        }
      };
    },
  );
}
export const rememberSensor = (sensor: Display["sensor"]) => transaction(undefined, sensor);
export async function loadConfig(base: Preferences) {
  const stored = await transaction();
  requireValid(stored.version === undefined || stored.version === 2);
  let profile = base,
    display = defaults,
    warning = false;
  try {
    display = validateDisplay({ ...defaults, ...stored.display });
  } catch {
    warning = true;
  }
  try {
    if (stored.profile !== undefined) profile = validateProfile(stored.profile);
  } catch {
    warning = true;
  }
  return { profile, display, warning };
}
export async function saveConfig({ profile, display }: Config) {
  await transaction({ profile: validateProfile(profile), display: validateDisplay(display) });
}
// Portable preferences never carry URLs, local files or device permissions.
export function portable({ display, profile }: Config) {
  const { wallpaper, sensor, ...appearance } = validateDisplay(display);
  const { avatar, links, ...settings } = validateProfile(profile);
  return { version: 1, settings, appearance };
}
export function parseBackup(json: string, current: Config): Config {
  requireValid(json.length < 65536);
  const data = JSON.parse(json);
  keys(data, ["version", "settings", "appearance"]);
  requireValid(data.version === 1);
  const template = portable(current);
  for (const key of ["settings", "appearance"] as const) {
    const expected = Object.keys(template[key]);
    keys(data[key], expected);
    requireValid(Object.keys(data[key]).length === expected.length);
  }
  return {
    profile: validateProfile({
      ...data.settings,
      avatar: current.profile.avatar,
      links: current.profile.links,
    }),
    display: validateDisplay({
      ...data.appearance,
      wallpaper: current.display.wallpaper,
      sensor: current.display.sensor,
    }),
  };
}

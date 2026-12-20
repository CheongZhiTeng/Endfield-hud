import { destination, type moduleRegistry } from "../hud/registry";
export type RecordId = Extract<(typeof moduleRegistry)[number], { kind: "records" }>["id"];
export type LinkId = Extract<(typeof moduleRegistry)[number], { kind: "link" }>["id"];
export const services: Record<LinkId, string> = {
  "031": "https://github.com/issues?q=is%3Aopen+is%3Aissue+assignee%3A%40me",
  "037": "",
  "038": "",
  "041": "",
  "044": "",
  "051": "https://drive.google.com/",
  "056": "https://classroom.google.com/",
  "059": "https://www.google.com/maps/",
  "060": "https://photos.google.com/",
  "058": "https://translate.google.com/",
  "071": "https://endfield.gryphline.com/en-us/news",
  "095": "https://myaccount.google.com/security-checkup",
};
export function githubLink(id: LinkId, repo: string, branch: string) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/(\.|\.\.)$/.test(repo)) return "";
  if (id === "038") return `https://github.com/${repo}/milestones`;
  if (
    !branch ||
    branch.length > 255 ||
    /[\s~^:?*\\[]/.test(branch) ||
    branch.includes("..") ||
    branch.split("/").some((p) => !p || p.startsWith("."))
  )
    return "";
  return `https://github.com/${repo}/commits/${branch.split("/").map(encodeURIComponent).join("/")}/`;
}
export const fields = {
  title: "Title",
  due: "Date",
  priority: "Priority",
  note: "Text",
  url: "HTTPS link",
  group: "Group",
  target: "Destination",
  purpose: "Purpose",
  used: "Used",
  cap: "Limit",
  unit: "Unit",
  status: "Status",
  device: "Device",
  resolution: "Resolution",
  fps: "FPS",
  quality: "Graphics quality",
  more: "Notes",
};
export type Field = keyof typeof fields;
export const choices: Partial<Record<Field, string[]>> = {
  priority: ["Normal", "High", "Low"],
  status: ["Backlog", "Playing", "Completed", "On hold"],
};
export const columns: Record<RecordId, Field[]> = {
  "002": ["title", "due", "priority"],
  "003": ["title", "note"],
  "005": ["title", "url", "group"],
  "008": ["title"],
  "042": ["title", "due"],
  "046": ["title", "target", "purpose", "more"],
  "049": ["title"],
  "050": ["title", "used", "cap", "unit"],
  "072": ["title", "due"],
  "073": ["title", "status", "more"],
  "074": ["title", "device", "resolution", "fps", "quality", "more"],
  "096": ["title", "url"],
};
export type Row = {
  key: string;
  updated: number;
  values: Partial<Record<Field, string>>;
  done: boolean;
  days: string[];
};
export type Snapshot = {
  version: 1;
  lists: Partial<Record<RecordId, Row[]>>;
  links: Partial<Record<LinkId, string>>;
};
export const empty: Snapshot = { version: 1, lists: {}, links: {} };
export const dayMs = 86400000;
export function today(zone: string, time = new Date()) {
  const tz = zone === "auto" ? undefined : zone;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(time);
}
export function remaining(date: string, day: string) {
  return (Date.parse(date) - Date.parse(day)) / dayMs;
}
export function streak(days: string[], day: string) {
  const set = new Set(days);
  let count = 0,
    time = Date.parse(day);
  if (!set.has(day)) time -= dayMs;
  while (set.has(new Date(time).toISOString().slice(0, 10))) {
    count++;
    time -= dayMs;
  }
  return count;
}
export function reminder(days: number) {
  return days < 0
    ? "Expired"
    : days === 0
      ? "Today"
      : days <= 1
        ? "1d"
        : days <= 7
          ? "7d"
          : days <= 14
            ? "14d"
            : days <= 30
              ? "30d"
              : "";
}
function validDate(s: string) {
  return (
    typeof s === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
export function validFields(id: RecordId, v: Row["values"]) {
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    !Object.keys(v).every((k) => columns[id].includes(k as Field))
  )
    return false;
  for (const k of columns[id]) {
    const raw = v[k] === undefined ? "" : v[k];
    if (
      typeof raw !== "string" ||
      raw.length > (k === "note" ? 40000 : k === "url" ? 2048 : k === "more" ? 2000 : 140)
    )
      return false;
    if (
      !raw.trim() &&
      !(["more", "group", "unit", "note", "purpose"].includes(k) || (k === "due" && id === "002"))
    )
      return false;
    if (choices[k] && !choices[k]?.includes(raw)) return false;
    if (k === "url" && !destination(raw)) return false;
    if (k === "due" && raw && !validDate(raw)) return false;
    if (
      ["used", "cap", "fps"].includes(k) &&
      (!/^\d+(\.\d+)?$/.test(raw) ||
        !Number.isFinite(Number(raw)) ||
        (k !== "used" && Number(raw) <= 0))
    )
      return false;
  }
  return id !== "050" || Number.isFinite((Number(v.used) * 100) / Number(v.cap));
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid module data");
}
function object(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value);
}
export function validate(s: Snapshot) {
  check(
    object(s) &&
      s.version === 1 &&
      object(s.lists) &&
      object(s.links) &&
      Object.keys(s).length === 3,
  );
  for (const [k, url] of Object.entries(s.links))
    check(Object.hasOwn(services, k) && typeof url === "string" && destination(url));
  for (const [key, list] of Object.entries(s.lists)) {
    const id = key as RecordId;
    check(Object.hasOwn(columns, id) && Array.isArray(list) && list.length <= 5000);
    const ids = new Set<string>();
    for (const r of list) {
      check(
        object(r) &&
          Object.keys(r).length === 5 &&
          typeof r.key === "string" &&
          /^[a-z0-9-]{1,64}$/i.test(r.key) &&
          !ids.has(r.key),
      );
      ids.add(r.key);
      check(
        Number.isSafeInteger(r.updated) &&
          r.updated >= 0 &&
          r.updated <= 8640000000000000 &&
          typeof r.done === "boolean" &&
          validFields(id, r.values),
      );
      check(
        Array.isArray(r.days) &&
          (id === "008" || !r.days.length) &&
          r.days.every(validDate) &&
          new Set(r.days).size === r.days.length,
      );
    }
  }
  return s;
}

import type { Entry } from "../navigation/layout";
import type { SymbolName } from "./Glyph";
export interface Item extends Entry {
  icon: SymbolName;
}
export const shortcuts: Item[] = [
  { id: "hub", label: "MicroHub", icon: "hub" },
  { id: "repos", label: "GitHub Repos", icon: "repos" },
  { id: "youtube", label: "YouTube", icon: "youtube" },
  { id: "spotify", label: "Spotify", icon: "spotify" },
];
export const moduleRegistry = [
  { id: "002", label: "Tasks", icon: "tasks" },
  { id: "003", label: "Quick notes", icon: "note" },
  { id: "004", label: "Focus timer", icon: "timer" },
  { id: "005", label: "Bookmarks", icon: "bookmark" },
  { id: "008", label: "Habit tracker", icon: "habit" },
  { id: "031", label: "Issue inbox", icon: "inbox" },
  { id: "037", label: "Commit history", icon: "history" },
  { id: "038", label: "Milestones", icon: "flag" },
  { id: "041", label: "DNS console", icon: "dns" },
  { id: "042", label: "Domain monitor", icon: "domain" },
  { id: "044", label: "D1 console", icon: "database" },
  { id: "046", label: "Route map", icon: "route" },
  { id: "049", label: "Deployment checklist", icon: "deploy" },
  { id: "050", label: "Usage ledger", icon: "usage" },
  { id: "051", label: "Drive", icon: "drive" },
  { id: "056", label: "Classroom", icon: "classroom" },
  { id: "059", label: "Maps", icon: "map" },
  { id: "060", label: "Photos", icon: "photo" },
  { id: "058", label: "Translate", icon: "language" },
  { id: "072", label: "Release calendar", icon: "calendar" },
  { id: "071", label: "Endfield news", icon: "news" },
  { id: "073", label: "Game library", icon: "games" },
  { id: "074", label: "Graphics presets", icon: "display" },
  { id: "095", label: "Account review", icon: "shield" },
  { id: "092", label: "Calculator", icon: "calculator" },
  { id: "093", label: "QR creator", icon: "qr" },
  { id: "096", label: "Passkey directory", icon: "key" },
] as const satisfies readonly Item[];
export type ModuleId = (typeof moduleRegistry)[number]["id"];
export interface ModulePreference {
  id: ModuleId;
  enabled: boolean;
}

const byId = new Map(moduleRegistry.map((item) => [item.id, item]));

export function visibleModules(order: readonly ModulePreference[]): Item[] {
  const result: Item[] = [];
  const seen = new Set<ModuleId>();
  for (const { id, enabled } of order) {
    const item = byId.get(id);
    if (!item || seen.has(id)) throw Error("Invalid module order");
    seen.add(id);
    if (enabled) result.push(item);
  }
  if (seen.size !== moduleRegistry.length) throw Error("Incomplete module order");
  return result;
}

export function moduleLabel(id: ModuleId) {
  return byId.get(id)?.label;
}

export const destinations = [...shortcuts, { id: "mail", label: "Gmail", icon: "mail" }];
export const personalization = {
  signature: "",
  card: "#095d70",
  trim: "#59dae6",
  labels: Object.fromEntries(destinations.map((d) => [d.id, d.label])) as Record<string, string>,
  locale: "en-GB",
  zone: "Asia/Kuala_Lumpur",
  twelve: false,
  seconds: true,
  date: "long",
};
export interface Preferences extends Readonly<typeof personalization> {
  name: string;
  avatar?: string;
  reduceMotion: boolean;
  links: Record<string, string>;
  modules: ModulePreference[];
}
export const initialSettings: Preferences = {
  ...personalization,
  name: "Czt101027",
  reduceMotion: false,
  links: {
    repos: "https://github.com/CheongZhiTeng?tab=repositories",
    youtube: "https://www.youtube.com/",
    spotify: "https://open.spotify.com/",
    hub: "https://fysamcs.github.io/",
    mail: "https://mail.google.com/",
  },
  modules: moduleRegistry.map(({ id }) => ({ id, enabled: true })),
};

export function destination(raw: string | undefined) {
  const input = raw?.trim();
  if (!input || input.length > 2048 || !/^https:\/\/[^/]/i.test(input) || /[\s\\]/.test(input))
    return;
  try {
    const url = new URL(input);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

export function openExternal(raw: string | undefined) {
  const url = destination(raw);
  if (url) window.open(url, "_blank", "noopener,noreferrer");
}

export const descriptions: Record<ModuleId, string> = {
  "002": "Track due dates and completion.",
  "003": "Save searchable plain text.",
  "004": "Count down study intervals.",
  "005": "Group saved HTTPS links.",
  "008": "Mark daily repetitions.",
  "031": "Open assigned GitHub issues.",
  "037": "Open a chosen branch history.",
  "038": "Open repository milestone progress.",
  "041": "Open zone record management.",
  "042": "Flag manually entered renewal deadlines.",
  "044": "Open database management.",
  "046": "Document subdomain destinations.",
  "049": "Check release readiness.",
  "050": "Compare entered usage to plan caps.",
  "051": "Open Google Drive files.",
  "056": "Open coursework home.",
  "059": "Open map search.",
  "060": "Open photo library.",
  "058": "Open language translator.",
  "072": "Sort entered launch dates.",
  "071": "Open official announcements.",
  "073": "Track backlog and completion.",
  "074": "Compare settings by device.",
  "095": "Open Google Security Checkup.",
  "092": "Evaluate basic arithmetic locally.",
  "093": "Encode a validated public link locally.",
  "096": "Index services with enrolled keys.",
};

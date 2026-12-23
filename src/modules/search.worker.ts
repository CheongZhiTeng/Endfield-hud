import type { Row } from "./model";

const index = new Map<string, string[]>();
type Message = { changed: Row[]; removed: string[] } | { needle: string; request: number };
self.onmessage = ({ data }: MessageEvent<Message>) => {
  if ("changed" in data) {
    for (const key of data.removed) index.delete(key);
    for (const row of data.changed)
      index.set(
        row.key,
        Object.values(row.values).map((v) => v.toLowerCase()),
      );
    return;
  }
  const matches: string[] = [];
  for (const [key, fields] of index)
    if (fields.some((value) => value.includes(data.needle))) matches.push(key);
  self.postMessage({ request: data.request, matches });
};

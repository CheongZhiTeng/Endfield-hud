import { benchmarkSample } from "../hud/fixture";
import { columns, empty, type RecordId, type Row, type Snapshot, validate } from "./model";

export type Change = (state: Snapshot) => Snapshot;
export type Scope = RecordId | "links";
export class Conflict extends Error {}
const ids = Object.keys(columns) as RecordId[];
const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;
type Entry = { id: RecordId; row: Row; order: number };
type Stats = { size: number; first: number; counts: Partial<Record<RecordId, number>> };
function metadata(tx: IDBTransaction, stats: Stats) {
  if (stats.size > 32 * 1024 * 1024) throw Error("Module storage full");
  tx.objectStore("data").put(stats, "stats");
}
function replace(
  tx: IDBTransaction,
  state: Snapshot,
  scope?: Scope,
  previous?: Snapshot,
  stats?: Stats,
) {
  const data = tx.objectStore("data"),
    rows = tx.objectStore("rows");
  const next = stats ?? { size: 0, first: 0, counts: {} };
  next.size += bytes(state) - (previous ? bytes(previous) : 0);
  if (!scope || scope === "links") data.put(state.links, "links");
  if (!scope) {
    rows.clear();
    next.counts = {};
    next.first = 0;
  }
  for (const id of ids) {
    if (scope && id !== scope) continue;
    if (scope) rows.delete(range(id));
    const list = state.lists[id];
    if (!list) {
      delete next.counts[id];
      continue;
    }
    next.counts[id] = list.length;
    list.forEach((row, order) => {
      rows.put({ id, row, order });
    });
  }
  metadata(tx, next);
}
function range(id: RecordId, after?: string) {
  return IDBKeyRange.bound(after ? [id, after] : [id], [id, []], true, true);
}
function upgrade(db: IDBDatabase, tx: IDBTransaction, version: number) {
  db.createObjectStore("rows", { keyPath: ["id", "row.key"] });
  if (!version) {
    db.createObjectStore("data");
    replace(tx, empty);
    return;
  }
  const data = tx.objectStore("data");
  const request = data.getAllKeys();
  request.onsuccess = () => {
    const keys = request.result;
    const values = data.getAll();
    values.onsuccess = () => {
      try {
        const legacy = new Map(keys.map((key, i) => [key, values.result[i]]));
        // Never clear unrecognized or incomplete legacy data during an upgrade.
        const allowed = version === 1 ? ["modules"] : [...ids, "links", "sizes"];
        if (keys.some((key) => typeof key !== "string" || !allowed.includes(key)))
          throw Error("Unknown legacy data");
        if (version === 2 && legacy.has("sizes")) {
          const sizes = legacy.get("sizes");
          if (
            !sizes ||
            typeof sizes !== "object" ||
            Array.isArray(sizes) ||
            Object.keys(sizes).some((key) => key !== "links" && !legacy.has(key))
          )
            throw Error("Missing legacy records");
        }
        const state: Snapshot =
          version === 1
            ? legacy.has("modules")
              ? legacy.get("modules")
              : empty
            : {
                version: 1,
                links: legacy.has("links") ? legacy.get("links") : {},
                lists: Object.fromEntries(
                  ids.filter((id) => legacy.has(id)).map((id) => [id, legacy.get(id)]),
                ),
              };
        validate(state);
        data.clear();
        replace(tx, state);
      } catch {
        tx.abort();
      }
    };
  };
}
function transaction<T>(write: boolean, work: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (benchmarkSample) return reject(Error("Benchmark storage disabled"));
    const req = indexedDB.open("endfield-tools", 3);
    let blocked = false;
    req.onupgradeneeded = (event) => {
      if (!req.transaction) return;
      if (blocked) {
        req.transaction.abort();
        return;
      }
      upgrade(req.result, req.transaction, event.oldVersion);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      blocked = true;
      reject(Error("Storage blocked"));
    };
    req.onsuccess = () => {
      const db = req.result;
      try {
        if (blocked) return;
        const tx = db.transaction(["data", "rows"], write ? "readwrite" : "readonly");
        let result: T, failure: unknown;
        tx.onabort = () => reject(failure ?? tx.error);
        tx.oncomplete = () => resolve(result);
        work(tx).then(
          (value) => {
            result = value;
          },
          (err) => {
            failure = err;
            tx.abort();
          },
        );
      } catch (err) {
        reject(err);
      } finally {
        db.close();
      }
    };
  });
}
function read<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// Bound structured-clone work per request. All pages belong to the same snapshot.
async function list(store: IDBObjectStore, id: RecordId, count: number) {
  const entries: Entry[] = [];
  while (entries.length < count) {
    const batch: Entry[] = await read(store.getAll(range(id, entries.at(-1)?.row.key), 256));
    if (!batch.length) throw Error("Incomplete list");
    entries.push(...batch);
  }
  if (entries.length !== count) throw Error("Invalid count");
  return entries.sort((a, b) => a.order - b.order).map((e) => e.row);
}
export function transact(change?: Change, scope?: Scope): Promise<Snapshot> {
  return transaction(!!change, async (tx) => {
    const data = tx.objectStore("data");
    const stats: Stats = await read(data.get("stats"));
    const state: Snapshot = { version: 1, lists: {}, links: {} };
    if (!scope || scope === "links") state.links = await read(data.get("links"));
    for (const id of ids) {
      const count = stats.counts[id];
      if ((!scope || scope === id) && count !== undefined)
        state.lists[id] = await list(tx.objectStore("rows"), id, count);
    }
    validate(state);
    if (!change) return state;
    const next = validate(change(state));
    if (
      scope &&
      scope !== "links" &&
      Object.hasOwn(state.lists, scope) !== Object.hasOwn(next.lists, scope)
    )
      throw Error("List shape changed");
    replace(tx, next, scope, state, stats);
    return next;
  });
}
// Point mutations read the committed row, never a tab's cached copy. Track the
// exact JSON byte delta including separators for the first/last list element.
export function mutateRow(
  id: RecordId,
  key: string,
  edit?: (row: Row | undefined) => Row | undefined,
) {
  return transaction(!!edit, async (tx) => {
    const rows = tx.objectStore("rows");
    const prior: Entry | undefined = await read(rows.get([id, key]));
    if (!edit) return prior?.row;
    const stats: Stats = await read(tx.objectStore("data").get("stats"));
    const next = edit(prior?.row);
    const count = stats.counts[id] ?? 0;
    if (next) {
      if (next.key !== key) throw Error("Invalid key");
      validate({ ...empty, lists: { [id]: [next] } });
      if (!prior) {
        if (count >= 5000) throw Error("List full");
        if (stats.counts[id] === undefined)
          stats.size += bytes({ [id]: [] }) - 2 + Number(Object.keys(stats.counts).length > 0);
        stats.counts[id] = count + 1;
      }
      stats.size += bytes(next) - (prior ? bytes(prior.row) : -Number(count > 0));
      rows.put({ id, row: next, order: prior?.order ?? --stats.first });
    } else if (prior) {
      stats.counts[id] = count - 1;
      stats.size -= bytes(prior.row) + Number(count > 1);
      rows.delete([id, key]);
    }
    metadata(tx, stats);
    return next;
  });
}

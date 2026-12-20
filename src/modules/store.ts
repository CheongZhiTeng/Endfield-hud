import { columns, empty, type RecordId, type Snapshot, validate } from "./model";

export type Change = (state: Snapshot) => Snapshot;
export type Scope = RecordId | "links";
export class Conflict extends Error {}
type Sizes = Partial<Record<Scope, number>>;
const keys = Object.keys(columns) as RecordId[];
const bytes = (value: unknown) => new Blob([JSON.stringify(value)]).size;

// Store the serialized size of each property, so a single edit never needs
// to load other modules just to enforce the portable backup limit.
function write(store: IDBObjectStore, state: Snapshot, sizes: Sizes, scope?: Scope) {
  if (!scope || scope === "links") {
    store.put(state.links, "links");
    sizes.links = bytes(state.links) - 2;
  }
  for (const id of keys) {
    if (scope && id !== scope) continue;
    const rows = state.lists[id];
    if (rows) {
      store.put(rows, id);
      sizes[id] = bytes({ [id]: rows }) - 2;
    } else {
      store.delete(id);
      delete sizes[id];
    }
  }
  const properties = keys.filter((id) => sizes[id] !== undefined);
  const size =
    bytes(empty) +
    (sizes.links ?? 0) +
    Math.max(0, properties.length - 1) +
    properties.reduce((sum, id) => sum + (sizes[id] ?? 0), 0);
  if (size > 32 * 1024 * 1024) throw Error("Module storage full");
  store.put(sizes, "sizes");
}

// A scoped transaction receives and returns just that module. Full reads are
// used at startup and for backup. Upgrade, validation and removal are atomic.
export function transact(change?: Change, scope?: Scope): Promise<Snapshot> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("endfield-tools", 2);
    let blocked = false;
    req.onupgradeneeded = (event) => {
      if (!event.oldVersion) {
        req.result.createObjectStore("data");
        return;
      }
      const tx = req.transaction;
      if (!tx) return;
      const store = tx.objectStore("data");
      const old = store.get("modules");
      old.onsuccess = () => {
        try {
          if (old.result !== undefined) {
            write(store, validate(old.result), {});
            store.delete("modules");
          }
        } catch {
          tx.abort();
        }
      };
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
        const tx = db.transaction("data", change ? "readwrite" : "readonly");
        const store = tx.objectStore("data");
        const state: Snapshot = { version: 1, lists: {}, links: {} };
        let next: Snapshot, failure: unknown;
        const reading: Scope[] = scope ? [scope] : [...keys, "links"];
        for (const id of reading) {
          const read = store.get(id);
          read.onsuccess = () => {
            if (read.result === undefined) return;
            if (id === "links") state.links = read.result;
            else state.lists[id] = read.result;
          };
        }
        // IDB requests on one store finish in the order issued.
        const sizes = store.get("sizes");
        sizes.onsuccess = () => {
          try {
            next = validate(state);
            if (change) {
              next = validate(change(next));
              write(store, next, sizes.result ?? {}, scope);
            }
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
        tx.onabort = () => reject(failure ?? tx.error);
        tx.oncomplete = () => resolve(next);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

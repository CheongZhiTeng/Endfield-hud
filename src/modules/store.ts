import { empty, type Snapshot, validate } from "./model";
export type Change = (state: Snapshot) => Snapshot;
// Read and modify the latest snapshot within one transaction, including across tabs.
export function transact(change?: Change): Promise<Snapshot> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("endfield-tools", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("data");
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error("Storage blocked"));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction("data", change ? "readwrite" : "readonly");
        const store = tx.objectStore("data");
        const read = store.get("modules");
        let next: Snapshot;
        read.onsuccess = () => {
          try {
            const previous = read.result === undefined ? empty : validate(read.result);
            next = change ? validate(change(previous)) : previous;
            if (change) {
              // Keep every export within the import limit.
              if (new Blob([JSON.stringify(next)]).size > 32 * 1024 * 1024)
                throw Error("Module storage full");
              store.put(next, "modules");
            }
          } catch {
            tx.abort();
          }
        };
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve(next);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}

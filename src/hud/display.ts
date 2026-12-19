import { useEffect, useState } from "react";

import type { MotionChoice } from "./orientation";
export const defaults = {
  smoothing: 70,
  sensitivity: 60,
  sensor: "ask" as MotionChoice,
  quality: "auto" as "auto" | "low" | "high",
  reflections: true,
  animation: 100,
  perspective: 100,
  parallax: 100,
  brightness: 30,
  blur: 4,
  ambient: true,
  opening: true,
  reduceMotion: false,
  wallpaper: undefined as Blob | undefined,
};
export type Display = typeof defaults;

// Store only appearance, never profile, shortcuts or local audio.
export function displayStore(value?: Display) {
  return new Promise<Display>((resolve, reject) => {
    const request = indexedDB.open("endfield-appearance", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("preferences");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Storage busy"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("preferences", value ? "readwrite" : "readonly");
      const store = tx.objectStore("preferences");
      const op = value ? store.put(value, "display") : store.get("display");
      tx.oncomplete = () => resolve(value ?? { ...defaults, ...op.result });
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export async function decodeWallpaper(file: File) {
  if (
    file.size > 12 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error();
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 3840 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Image encoding failed"))),
        "image/webp",
        0.9,
      ),
    );
  } finally {
    image.close();
  }
}

export function useObjectUrl(file?: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) {
      setUrl(undefined);
      return;
    }
    const current = URL.createObjectURL(file);
    setUrl(current);
    return () => URL.revokeObjectURL(current);
  }, [file]);
  return url;
}

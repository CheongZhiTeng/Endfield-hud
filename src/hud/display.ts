import { useEffect, useState } from "react";

import type { MotionChoice } from "./orientation";
export const defaults = {
  accent: "#ffeb49",
  zoom: 100,
  opacity: 100,
  positionX: 50,
  positionY: 50,
  sound: false,
  volume: 30,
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

export async function decodeWallpaper(file: File) {
  if (
    file.size > 12 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error();
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (
    !head.startsWith("\x89PNG\r\n\x1a\n") &&
    !head.startsWith("\xff\xd8\xff") &&
    !(head.startsWith("RIFF") && head.slice(8) === "WEBP")
  )
    throw Error();
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 3840 / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    if (typeof OffscreenCanvas !== "undefined") {
      const surface = new OffscreenCanvas(width, height);
      const painter = surface.getContext("2d");
      if (painter && surface.convertToBlob) {
        painter.drawImage(image, 0, 0, width, height);
        return await surface.convertToBlob({ type: "image/webp", quality: 0.9 });
      }
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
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

// Settings previews and the scene share the same decoded resource.
const urls = new WeakMap<Blob, { url: string; users: number }>();
export function useObjectUrl(file?: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) {
      setUrl(undefined);
      return;
    }
    const entry = urls.get(file) ?? { url: URL.createObjectURL(file), users: 0 };
    urls.set(file, entry);
    entry.users++;
    setUrl(entry.url);
    return () => {
      if (--entry.users === 0) {
        URL.revokeObjectURL(entry.url);
        urls.delete(file);
      }
    };
  }, [file]);
  return url;
}

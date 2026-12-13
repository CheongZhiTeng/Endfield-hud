export function wheelPixels(delta: number, mode: number, pageHeight: number, lineHeight = 16) {
  if (!Number.isFinite(delta)) return 0;
  if (mode === 1) return delta * lineHeight;
  if (mode === 2) return delta * pageHeight;
  return delta;
}

export function nextIndex(key: string, index: number, count: number) {
  if (!count) return;
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "ArrowLeft":
      return index - (index % 2);
    case "ArrowRight":
      return Math.min(count - 1, index - (index % 2) + 1);
    case "ArrowUp":
      return index < 2 ? index : index - 2;
    case "ArrowDown":
      return index + 2 < count ? index + 2 : index;
  }
}

export function reveal(index: number, offset: number, pitch: number, viewport: number) {
  const top = Math.floor(index / 2) * pitch;
  return Math.max(top + pitch - viewport, Math.min(top, offset));
}

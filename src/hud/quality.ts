import type { Display } from "./display";

// Automatic chooses a compositing strategy, never a lower effects preset.
export function sharedDial(quality: Display["quality"], compact: boolean) {
  return quality === "low" || (quality === "auto" && compact);
}

// Keep the same time constant across refresh rates. A big input change
// catches up faster, then returns to the configured damping near the target.
export function followWeight(elapsed: number, distance: number, smoothing: number) {
  const response = 15 + smoothing * 0.82;
  const boost = 1 + Math.min(1, distance * 2) * 1.6;
  return -Math.expm1((-Math.max(0, elapsed) * boost) / response);
}

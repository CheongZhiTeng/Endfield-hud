// A tier changes only after consecutive slow or fast one-second windows.
// Tier 1 reduces ambient cadence, tier 2 also drops expensive reflections.
export type Tier = 0 | 1 | 2;
export function adaptiveQuality(initial: Tier = 0) {
  let tier = initial,
    slow = 0,
    fast = 0;
  return (fps: number): Tier => {
    slow = fps < (tier === 0 ? 24 : 18) ? slow + 1 : 0;
    fast = fps > 40 ? fast + 1 : 0;
    if (slow >= 3 && tier < 2) {
      tier = tier === 0 ? 1 : 2;
      slow = 0;
    } else if (fast >= 8 && tier > 0) {
      tier = tier === 2 ? 1 : 0;
      fast = 0;
    }
    return tier;
  };
}

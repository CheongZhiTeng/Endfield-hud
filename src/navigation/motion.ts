// DesktopScrollMotion, adapted from DDDuoDuo/EndfieldHUD. Time is in seconds.
// License in public/EndfieldHUD-LICENSE.txt.
export const moduleTransition = "300ms cubic-bezier(.18,.72,.26,1)";
export const standardEasing = "cubic-bezier(.2,.8,.2,1)";
const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n));

// Match the original 65% weighting at 60 Hz, independent of touch sampling rate.
export function touchVelocity(previous: number, delta: number, elapsed: number) {
  const dt = Math.max(0.001, elapsed);
  const weight = 1 - 0.35 ** (60 * dt);
  return previous + weight * (delta / dt - previous);
}

export class ScrollMotion {
  position = 1;
  target = 1;
  private velocity = 0;
  private lastTime = 0;
  private edge = 0;
  private tolerance = 0.0001;
  private raw: number | null = null;

  get animating() {
    return (
      this.raw === null &&
      (Math.abs(this.position - this.target) > this.tolerance ||
        Math.abs(this.velocity) > this.tolerance * 18)
    );
  }
  canScroll(direction: number) {
    return direction < 0 ? this.target < 1 - 1e-9 : this.target > 1e-9;
  }
  reset(value = 1) {
    this.target = this.position = Number.isFinite(value) ? clamp(value) : 1;
    this.velocity = 0;
    this.raw = null;
  }
  scroll(delta: number, hidden: number, time: number, reduced = false) {
    if (![delta, hidden, time].every(Number.isFinite) || hidden <= 0) return;
    this.advance(time);
    this.raw = null;
    this.edge = 180 / Math.max(1, hidden);
    this.tolerance = Math.min(0.0001, 0.25 / hidden);
    const requested = this.target + delta;
    this.target = clamp(requested);
    if (reduced) {
      this.reset(this.target);
      return;
    }
    const overflow = requested - this.target;
    if (overflow) {
      this.position = clamp(
        this.position + clamp(overflow * 0.55, -this.edge * 0.5, this.edge * 0.5),
        -this.edge,
        1 + this.edge,
      );
    }
    if (!this.animating) this.reset(this.target);
  }
  drag(delta: number, hidden: number, time: number, reduced = false) {
    if (![delta, hidden, time].every(Number.isFinite) || hidden <= 0) return;
    this.advance(time);
    const edge = 240 / Math.max(1, hidden);
    this.edge = edge;
    this.tolerance = Math.min(0.0001, 0.25 / hidden);
    if (this.raw === null) {
      const bound = clamp(this.position);
      const excess = this.position - bound;
      this.raw = bound + excess / Math.max(0.001, 1 - Math.abs(excess) / edge);
      this.velocity = 0;
    }
    const limit = 10000 / Math.max(1, hidden);
    this.raw = clamp(this.raw + delta, -limit, 1 + limit);
    this.target = clamp(this.raw);
    const excess = this.raw - this.target;
    this.position = reduced ? this.target : this.target + excess / (1 + Math.abs(excess) / edge);
  }
  release(time: number) {
    this.raw = null;
    this.lastTime = time;
    if (!this.animating) this.reset(this.target);
  }
  advance(time: number) {
    if (!Number.isFinite(time) || time < this.lastTime) return this.position;
    const dt = Math.min(2, time - this.lastTime);
    this.lastTime = time;
    if (!dt || !this.animating) return this.position;
    const d = this.position - this.target;
    const b = (this.velocity + 11 * d) / 15;
    const e = Math.exp(-11 * dt),
      c = Math.cos(15 * dt),
      s = Math.sin(15 * dt);
    this.position = clamp(this.target + e * (d * c + b * s), -this.edge, 1 + this.edge);
    this.velocity = e * ((15 * b - 11 * d) * c - (15 * d + 11 * b) * s);
    if (dt >= 1 || !this.animating) this.reset(this.target);
    return this.position;
  }
}

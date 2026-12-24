// One clock per mounted HUD. Each task must explicitly request its next frame.
type Task = (time: number) => void;
export class FrameScheduler {
  private pending = new Map<number, Task>();
  private renders = new Map<number, Task>();
  private handle = 0;
  private serial = 0;
  private start = 0;
  readonly state = {
    time: 0,
    delta: 0,
    pitch: 0,
    yaw: 0,
    x: 0,
    y: 0,
    glActive: false,
    lightX: 0,
    lightY: 0,
    revision: 0,
    cost: 0,
    bearing: -158,
    intensity: 1,
    faceX: 0,
    faceY: 0,
  };
  request(task: Task, phase: "update" | "render" = "update") {
    const id = ++this.serial;
    (phase === "render" ? this.renders : this.pending).set(id, task);
    if (!this.handle && !document.hidden) this.handle = requestAnimationFrame(this.tick);
    return id;
  }
  cancel(id: number) {
    this.pending.delete(id);
    this.renders.delete(id);
    if (!this.pending.size && !this.renders.size && this.handle) {
      cancelAnimationFrame(this.handle);
      this.handle = 0;
    }
  }
  visibility = () => {
    cancelAnimationFrame(this.handle);
    this.handle = this.start = 0;
    if (!document.hidden && (this.pending.size || this.renders.size))
      this.handle = requestAnimationFrame(this.tick);
  };
  private tick = (time: number) => {
    this.handle = 0;
    const now = performance.now();
    this.state.delta = this.start ? time - this.start : 0;
    this.state.time = this.start = time;
    const last = this.serial;
    // The GPU must sample the pose and menu bearing from this very frame.
    this.run(this.pending, last, time);
    this.run(this.renders, last, time);
    this.state.cost = performance.now() - now;
  };
  private run(queue: Map<number, Task>, last: number, time: number) {
    for (const [id, task] of queue) {
      if (id > last) break;
      queue.delete(id);
      try {
        task(time);
      } catch (error) {
        reportError(error);
      }
    }
  }
}
export const frames = new FrameScheduler();
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", frames.visibility);

// CSS ease-in-out (0.42,0,0.58,1), alternating every 24 seconds.
export function surveyPhase(ms: number) {
  const x = 1 - Math.abs(1 - (ms % 48000) / 24000);
  let t = x;
  for (let i = 0; i < 4; i++)
    t -= (((0.52 * t - 0.78) * t + 1.26) * t - x) / (1.56 * t * t - 1.56 * t + 1.26);
  return t * t * (3 - 2 * t);
}

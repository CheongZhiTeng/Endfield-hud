import { afterEach, expect, test, vi } from "vitest";
import { FrameScheduler } from "../src/hud/frames";

function clock() {
  const page = { hidden: false };
  let handle = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("document", page);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callbacks.set(++handle, callback);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => callbacks.delete(id));
  const step = (time: number) => {
    const tasks = [...callbacks.values()];
    callbacks.clear();
    for (const task of tasks) task(time);
  };
  return { page, callbacks, step, scheduler: new FrameScheduler() };
}
afterEach(() => {
  vi.unstubAllGlobals();
});

test("one clock runs updates before rendering and defers nested requests", () => {
  const { scheduler, callbacks, step } = clock();
  const calls: number[] = [];
  scheduler.request(() => calls.push(scheduler.state.yaw), "render");
  scheduler.request(() => {
    scheduler.state.yaw = 3;
    scheduler.request((t) => calls.push(t), "render");
  });
  const id = scheduler.request(() => calls.push(-1));
  scheduler.cancel(id);
  expect(callbacks.size).toBe(1);
  step(16);
  expect(calls).toEqual([3]);
  step(24);
  expect(scheduler.state.delta).toBe(8);
  expect(calls).toEqual([3, 24]);
  expect(callbacks.size).toBe(0);
});
test("hidden tabs pause both phases without charging background time", () => {
  const { scheduler, page, callbacks, step } = clock();
  const render = vi.fn();
  scheduler.request(render, "render");
  step(16);
  scheduler.request(render, "render");
  page.hidden = true;
  scheduler.visibility();
  expect(callbacks.size).toBe(0);
  step(500);
  page.hidden = false;
  scheduler.visibility();
  step(550);
  expect(render).toHaveBeenCalledTimes(2);
  expect(scheduler.state.delta).toBe(0);
  scheduler.cancel(scheduler.request(render, "render"));
  expect(callbacks.size).toBe(0);
});

import { type Mode, quickSeconds, type Scenario, sample, selector } from "./benchmark";
import { median, metrics, withinBudget } from "./benchStats";
import type { Target } from "./frameStats";
import { moduleRegistry } from "./registry";

export const labels: Record<Scenario, string> = {
  idle: "静止",
  pointer: "鼠标移动",
  wheel: "菜单滚动",
  combined: "移动与滚动",
  modules: "27 个模块",
  settings: "显示设置",
  data: "笔记搜索",
  mobile: "竖屏触控",
};
export const targets = [60, 120, 144, 165, 240] as const;
export type Options = {
  modes: readonly Mode[];
  scenes: readonly Scenario[];
  rounds: number;
  seconds?: number;
  warm: number;
  target: Target | "auto";
};
export type Progress = { text: string; series: number[]; target?: Target };
const tick = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const ids = moduleRegistry.map((m) => m.id);
export function secondsFor(scene: Scenario, options: Options) {
  return Math.max(scene === "modules" ? 20 : 0, options.seconds ?? quickSeconds[scene]);
}
async function waitFor(frame: HTMLIFrameElement, query: string, signal: AbortSignal) {
  const start = performance.now();
  while (true) {
    signal.throwIfAborted();
    const node = frame.contentDocument?.querySelector<HTMLElement>(query);
    if (node) return node;
    if (performance.now() - start > 15000)
      throw Error("场景加载超时，请检查浏览器的图形加速和动态效果设置。");
    await tick();
  }
}
async function prepare(slot: HTMLElement, mode: Mode, scene: Scenario, signal: AbortSignal) {
  const frame = document.createElement("iframe");
  frame.tabIndex = -1;
  frame.title = mode;
  frame.src = `?benchmark=sample&renderer=${mode}`;
  if (scene === "mobile") {
    frame.style.width = "390px";
    frame.style.height = "844px";
    frame.style.transform = `translate(-50%,-50%) scale(${Math.min(1, innerWidth / 390, innerHeight / 844)})`;
  }
  slot.replaceChildren(frame);
  const ready = await waitFor(frame, selector(mode), signal);
  if (scene === "settings") {
    (await waitFor(frame, 'button[aria-label="Settings"]', signal)).click();
    (await waitFor(frame, ".sections button:nth-child(3)", signal)).click();
    await waitFor(frame, 'input[aria-label="Background brightness"]', signal);
  }
  if (scene === "data") {
    (await waitFor(frame, 'button[data-id="003"]', signal)).click();
    await waitFor(frame, ".row-title", signal);
  }
  return ready.ownerDocument;
}
export async function runBench(
  slot: HTMLElement,
  options: Options,
  signal: AbortSignal,
  progress: (p: Progress) => void,
) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches)
    throw Error("测试需要全特效，请先关闭系统的减少动态效果。");
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  const webgl2 = !!gl;
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  const cadence = [];
  let last = await tick();
  for (let i = 0; i < 65; i++) {
    signal.throwIfAborted();
    const now = await tick();
    if (i >= 5) cadence.push(now - last);
    last = now;
  }
  const hz = 1000 / (cadence.sort((a, b) => a - b)[30] || 16.67);
  const target =
    options.target === "auto"
      ? (targets.filter((x) => x <= hz * 1.04).at(-1) ?? 60)
      : options.target;
  const info = {
    build: document.querySelector<HTMLScriptElement>("script[type=module]")?.src.split("/").pop(),
    viewport: [innerWidth, innerHeight],
    screen: [screen.width, screen.height],
    dpr: devicePixelRatio,
    callbackHz: Math.round(hz * 100) / 100,
    target,
    webgl2,
    quality: "high",
    hardwareCertified: false,
    options,
  };
  const samples: {
    mode: Mode;
    scenario: Scenario;
    round: number;
    stats: ReturnType<typeof metrics>;
    series: number[];
    visited: number;
  }[] = [];
  const failures: { mode: Mode; scenario: Scenario; round: number; reason: string }[] = [];
  const blocked = new Set<Mode>();
  for (let round = 1; round <= options.rounds; round++) {
    for (const mode of round % 2 ? options.modes : [...options.modes].reverse()) {
      if (blocked.has(mode)) continue;
      for (const scenario of options.scenes) {
        const label = `${round}/${options.rounds} · ${mode} · ${labels[scenario]}`;
        const seconds = secondsFor(scenario, options);
        const series: number[] = [];
        try {
          if (!webgl2 && mode !== "css") throw Error("WebGL2 不可用");
          progress({ text: `${label} · 准备中`, series, target });
          const doc = await prepare(slot, mode, scenario, signal);
          const start = await tick();
          while ((await tick()) - start < options.warm * 1000) signal.throwIfAborted();
          const { gaps, visited } = await sample(
            { mode, scenario, length: seconds * 1000, ids },
            {
              signal,
              document: doc,
              report(elapsed, fps) {
                series.push(Math.round(fps * 10) / 10);
                progress({
                  text: `${label} · 剩余 ${Math.max(0, Math.ceil(seconds - elapsed / 1000))} 秒`,
                  series: series.slice(-60),
                  target,
                });
              },
            },
          );
          samples.push({ mode, scenario, round, stats: metrics(gaps, target), series, visited });
        } catch (error) {
          signal.throwIfAborted();
          failures.push({
            mode,
            scenario,
            round,
            reason: error instanceof Error ? error.message : String(error),
          });
          blocked.add(mode);
          break;
        } finally {
          slot.replaceChildren();
        }
      }
    }
  }
  const results = options.modes.flatMap((mode) =>
    options.scenes.flatMap((scenario) => {
      const rows = samples.filter((r) => r.mode === mode && r.scenario === scenario);
      if (rows.length !== options.rounds) return [];
      const stats = median(rows.map((r) => r.stats));
      return [
        {
          mode,
          scenario,
          scene: labels[scenario],
          ...stats,
          frames: stats.samples,
          late: stats.latePct,
          callbackBudget: withinBudget(stats, target),
        },
      ];
    }),
  );
  return {
    ...info,
    status: failures.length ? "incomplete" : "completed",
    samples,
    results,
    failures,
  };
}

import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { frameStats, type Target } from "./frameStats";
import "./quickBench.css";

const phases = [
  ["静止", 10],
  ["相机移动", 20],
  ["菜单滚动", 15],
  ["组合操作", 20],
] as const;
type Mode = "css" | "webgl2";
type Row = {
  mode: Mode;
  scene: string;
  fps: number;
  p95: number;
  low1: number;
  late: number;
  frames: number;
};
const round = (v: number) => Math.round(v * 100) / 100;
const tick = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
async function measure(
  frame: HTMLIFrameElement,
  mode: Mode,
  target: Target,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const rows: Row[] = [];
  const start = performance.now();
  progress(`${mode} · 加载高画质场景`);
  frame.src = `?benchmark=sample&renderer=${mode}`;
  const ready = mode === "webgl2" ? '.dial-face[data-renderer="webgl2"] canvas' : ".glint";
  const getHud = () =>
    frame.contentDocument?.querySelector<HTMLElement>(
      '.hud[data-intro="false"][data-ambient="true"][data-low="false"]',
    );
  while (!getHud()?.querySelector(ready)) {
    signal.throwIfAborted();
    if (performance.now() - start > 15000)
      throw Error(`${mode} 启动失败，请检查 WebGL2 或系统减少动态效果设置。`);
    await tick();
  }
  const hud = getHud();
  const menu = hud?.querySelector<HTMLElement>(".viewport");
  const stage = hud?.querySelector<HTMLElement>(".stage");
  if (!hud || !menu || !stage) throw Error("场景未就绪");
  const dial = hud.querySelector(".dial-face");
  const check = () => {
    signal.throwIfAborted();
    if (
      !hud.isConnected ||
      hud.dataset.ambient !== "true" ||
      (dial?.getAttribute("data-renderer") ?? "css") !== mode
    )
      throw Error("场景或渲染器发生变化，请重新测试。");
  };
  const warm = await tick();
  while ((await tick()) - warm < 1000) check();
  for (const [i, [scene, seconds]] of phases.entries()) {
    const moves = i === 1 || i === 3,
      scrolls = i >= 2;
    const gaps: number[] = [];
    const initial = stage.style.translate;
    let moved = false,
      scrolled = false,
      offset = 0,
      remaining = 0;
    const begin = await tick();
    let last = begin;
    while (last - begin < seconds * 1000) {
      check();
      const t = (last - begin) / 1000;
      if (Math.ceil(seconds - t) !== remaining) {
        remaining = Math.ceil(seconds - t);
        progress(`${mode === "css" ? "1/2 CSS" : "2/2 WebGL2"} · ${scene} · ${remaining} s`);
      }
      if (moves) {
        hud.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerType: "mouse",
            isPrimary: true,
            clientX: innerWidth * (0.5 + 0.37 * Math.sin(3 * t)),
            clientY: innerHeight * (0.5 + 0.32 * Math.cos(2 * t)),
          }),
        );
        moved ||= stage.style.translate !== initial;
      }
      if (scrolls) {
        const next = 360 * (1 - Math.cos(t * Math.PI));
        menu.dispatchEvent(
          new WheelEvent("wheel", { deltaY: next - offset, bubbles: true, cancelable: true }),
        );
        offset = next;
        scrolled ||= menu.dataset.fadeTop === "true";
      }
      const now = await tick();
      gaps.push(now - last);
      last = now;
    }
    check();
    if ((moves && !moved) || (scrolls && !scrolled)) throw Error("未检测到预期的相机或菜单移动。");
    const { fps, p95, missed } = frameStats(gaps, target);
    const tail = gaps.sort((a, b) => b - a).slice(0, Math.ceil(gaps.length * 0.01));
    rows.push({
      mode,
      scene,
      frames: gaps.length,
      fps: round(fps),
      p95: round(p95),
      low1: round((1000 * tail.length) / tail.reduce((a, b) => a + b, 0)),
      late: round((100 * missed) / gaps.length),
    });
    // Return to a common pose and menu origin outside the timed window.
    hud.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerType: "mouse",
        clientX: innerWidth / 2,
        clientY: innerHeight / 2,
      }),
    );
    menu
      .querySelector("button:enabled")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    const reset = await tick();
    while ((await tick()) - reset < 750) check();
  }
  return rows;
}

function QuickBench() {
  const slot = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);
  const [status, message] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [json, setJson] = useState("");
  async function run() {
    if (controller.current || !slot.current) return;
    const job = new AbortController();
    controller.current = job;
    setRunning(true);
    setRows([]);
    setJson("");
    const stop = () => job.abort(Error("视口或标签页状态改变，请保持前台并重测。"));
    document.addEventListener("visibilitychange", stop);
    window.addEventListener("resize", stop);
    try {
      message("正在估算浏览器刷新节奏…");
      const gaps = [];
      let last = await tick();
      for (let i = 0; i < 65; i++) {
        job.signal.throwIfAborted();
        const now = await tick();
        if (i >= 5) gaps.push(now - last);
        last = now;
      }
      const hz = round(1000 / (gaps.sort((a, b) => a - b)[30] || 16.67));
      const target = ([60, 120, 144, 165, 240] as const).filter((x) => x <= hz * 1.04).at(-1) ?? 60;
      const results: Row[] = [];
      for (const mode of ["css", "webgl2"] as const) {
        const frame = document.createElement("iframe");
        frame.title = `HUD ${mode}`;
        frame.tabIndex = -1;
        slot.current.replaceChildren(frame);
        results.push(...(await measure(frame, mode, target, job.signal, message)));
        setRows([...results]);
      }
      const result = {
        viewport: [innerWidth, innerHeight],
        screen: [screen.width, screen.height],
        dpr: devicePixelRatio,
        callbackHz: hz,
        target,
        quality: "high",
        results,
      };
      setJson(JSON.stringify(result, null, 2));
      message(
        `${innerWidth} × ${innerHeight} · DPR ${devicePixelRatio} · 回调约 ${hz} Hz · ${target} FPS 预算`,
      );
    } catch (e) {
      message(e instanceof Error ? e.message : "测试中止");
    } finally {
      document.removeEventListener("visibilitychange", stop);
      window.removeEventListener("resize", stop);
      slot.current?.replaceChildren();
      controller.current = null;
      setRunning(false);
    }
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = `HUD-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <main>
      <div ref={slot} className="slot" />
      {running ? (
        <div className="progress">
          {status}{" "}
          <button type="button" onClick={() => controller.current?.abort(Error("已停止测试"))}>
            停止
          </button>
        </div>
      ) : (
        <>
          <header>ENDFIELD　/　PERFORMANCE</header>
          <h1>全特效性能对照</h1>
          <p>
            约 2 分 30 秒。保持前台和窗口大小不变，依次测试 CSS 和基础
            WebGL2。使用临时高画质设置，结果仅保留在本页。
          </p>
          <p role="status">{status}</p>
          {rows.length > 0 && (
            <div className="report">
              <table>
                <thead>
                  <tr>
                    {["渲染器", "场景", "FPS", "1% Low", "P95 ms", "慢帧 %"].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.mode + r.scene}>
                      <td>{r.mode}</td>
                      <td>{r.scene}</td>
                      <td>{r.fps}</td>
                      <td>{r.low1}</td>
                      <td>{r.p95}</td>
                      <td>{r.late}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p>统计浏览器帧回调。慢帧指超过目标帧间隔 1.5 倍的样本。WebGL2 也可能使用软件渲染。</p>
          <button type="button" onClick={run}>
            开始测试
          </button>
          {json && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(json);
                    message("已复制 JSON");
                  } catch {
                    message("复制失败，请下载 JSON");
                  }
                }}
              >
                复制结果
              </button>
              <button type="button" onClick={download}>
                下载 JSON
              </button>
            </>
          )}
          <a href="./">返回 HUD</a>
        </>
      )}
    </main>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<QuickBench />);

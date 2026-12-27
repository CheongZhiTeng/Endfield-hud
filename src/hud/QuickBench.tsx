import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { type Mode, renderers, type Scenario, scenarios } from "./benchmark";
import { limits } from "./benchStats";
import type { Target } from "./frameStats";
import { labels, type Options, type Progress, runBench, secondsFor, targets } from "./runBench";
import "./quickBench.css";

type Report = Awaited<ReturnType<typeof runBench>>;
const presets = ["快速", "完整", "自定义"] as const;
const pair = renderers.slice(0, 2);
const basic = scenarios.slice(0, 4);
const quick: Options = { modes: pair, scenes: basic, rounds: 1, warm: 1, target: "auto" };
const full: Options = {
  modes: renderers,
  scenes: scenarios,
  rounds: 5,
  warm: 10,
  seconds: 60,
  target: "auto",
};

function toggle<T>(items: readonly T[], key: T) {
  return items.includes(key) ? items.filter((item) => item !== key) : [...items, key];
}
function Plot({ series, target }: { series: number[]; target: number }) {
  const top = Math.max(target * 1.15, ...series);
  const y = (fps: number) => 48 - (46 * fps) / top;
  return (
    <svg viewBox="0 0 240 50" role="img" aria-label="最近 30 秒帧率，虚线为目标">
      <path d={`M0 ${y(target)}H240`} stroke="#d2d8dc" strokeDasharray="3 4" opacity=".55" />
      <polyline
        fill="none"
        stroke="#ffeb49"
        strokeWidth="2"
        points={series.map((v, i) => `${240 - (series.length - 1 - i) * 4},${y(v)}`).join(" ")}
      />
    </svg>
  );
}
function Results({ report }: { report: Report }) {
  const goal = limits(report.target);
  const f = (n: number) => Number(n.toFixed(2));
  return (
    <section>
      <h2>测试结果</h2>
      <p>
        {report.viewport.join(" × ")}　DPR {report.dpr}　回调约 {report.callbackHz} Hz　WebGL2{" "}
        {report.webgl2 ? "可用" : "不可用"}
      </p>
      {report.failures.map((row) => (
        <p key={row.mode} className="warning">
          {row.mode} · {labels[row.scenario]} 中断，后续场景已跳过。{row.reason}
        </p>
      ))}
      {report.results.length > 0 && (
        <div className="report">
          <table>
            <thead>
              <tr>
                {["渲染器", "场景", "FPS", "1% Low", "P95 ms", "慢帧 %", "回调预算"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.results.map((r) => {
                const gaps = [
                  r.fps < goal.fps && `FPS 差 ${f(goal.fps - r.fps)}`,
                  r.low1 < goal.low1 && `低帧差 ${f(goal.low1 - r.low1)}`,
                  r.p95 > goal.p95 && `P95 超 ${f(r.p95 - goal.p95)} ms`,
                  r.latePct >= goal.latePct && "慢帧 ≥ 1%",
                ].filter(Boolean);
                return (
                  <tr key={r.mode + r.scenario}>
                    <td>{r.mode}</td>
                    <td>{r.scene}</td>
                    <td>{r.fps}</td>
                    <td>{r.low1}</td>
                    <td>{r.p95}</td>
                    <td>{r.latePct}</td>
                    <td className={r.callbackBudget ? "pass" : "warning"}>
                      {r.callbackBudget ? "通过" : gaps.join(" · ")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p>
        {report.target} FPS 目标要求平均 ≥ {f(goal.fps)}，1% Low ≥ {f(goal.low1)}，P95 ≤{" "}
        {f(goal.p95)} ms，慢帧占比低于 1%。
      </p>
    </section>
  );
}
function QuickBench() {
  const slot = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [preset, select] = useState<(typeof presets)[number]>("快速");
  const [custom, configure] = useState<Options>({ ...quick, seconds: 10 });
  const [progress, show] = useState<Progress>();
  const [status, message] = useState("");
  const [report, finish] = useState<Report>();
  const options = preset === "快速" ? quick : preset === "完整" ? full : custom;
  const duration =
    options.rounds *
    options.modes.length *
    options.scenes.reduce((sum, s) => sum + secondsFor(s, options) + options.warm, 0);
  async function run() {
    if (controller.current || !slot.current) return;
    const job = new AbortController();
    controller.current = job;
    finish(undefined);
    message("");
    show({ text: "正在估算浏览器刷新节奏…", series: [] });
    const stop = () => job.abort(Error("视口或标签页状态改变，请保持前台并重测。"));
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    document.addEventListener("visibilitychange", stop);
    window.addEventListener("resize", stop);
    motion.addEventListener("change", stop);
    try {
      const data = await runBench(slot.current, options, job.signal, show);
      job.signal.throwIfAborted();
      finish(data);
      message(data.failures.length ? "部分测试中断，报告仅统计轮次完整的场景。" : "测试完成");
    } catch (error) {
      message(error instanceof Error ? error.message : "测试中止");
    } finally {
      document.removeEventListener("visibilitychange", stop);
      window.removeEventListener("resize", stop);
      motion.removeEventListener("change", stop);
      slot.current?.replaceChildren();
      controller.current = null;
      show(undefined);
    }
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
    );
    a.download = `HUD-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <main>
      <div ref={slot} className="slot" />
      {progress ? (
        <div className="progress">
          <div>
            {progress.text}
            <button type="button" onClick={() => controller.current?.abort(Error("已停止测试"))}>
              停止
            </button>
          </div>
          {progress.target && (
            <>
              <b>{progress.series.at(-1) ?? "…"} FPS</b>　目标 {progress.target}
              <Plot series={progress.series} target={progress.target} />
            </>
          )}
        </div>
      ) : (
        <>
          <header>
            ENDFIELD　/　性能测试<a href="./">返回 HUD ↗</a>
          </header>
          <h1>全特效性能对照</h1>
          <div className="tabs">
            {presets.map((k) => (
              <button key={k} type="button" aria-pressed={preset === k} onClick={() => select(k)}>
                {k}
              </button>
            ))}
          </div>
          {preset === "自定义" ? (
            <>
              <fieldset>
                <legend>渲染器</legend>
                {renderers.map((m) => (
                  <label key={m}>
                    <input
                      type="checkbox"
                      checked={custom.modes.includes(m)}
                      onChange={() =>
                        configure({ ...custom, modes: toggle<Mode>(custom.modes, m) })
                      }
                    />
                    {m}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>场景</legend>
                {scenarios.map((s) => (
                  <label key={s}>
                    <input
                      type="checkbox"
                      checked={custom.scenes.includes(s)}
                      onChange={() =>
                        configure({ ...custom, scenes: toggle<Scenario>(custom.scenes, s) })
                      }
                    />
                    {labels[s]}
                  </label>
                ))}
              </fieldset>
              <div className="controls">
                <label>
                  目标 FPS
                  <select
                    value={custom.target}
                    onChange={(e) =>
                      configure({
                        ...custom,
                        target:
                          e.target.value === "auto" ? "auto" : (Number(e.target.value) as Target),
                      })
                    }
                  >
                    <option value="auto">自动</option>
                    {targets.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  每场秒数
                  <select
                    value={custom.seconds}
                    onChange={(e) => configure({ ...custom, seconds: Number(e.target.value) })}
                  >
                    {[5, 10, 20, 30, 60].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  轮数
                  <select
                    value={custom.rounds}
                    onChange={(e) => configure({ ...custom, rounds: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 5].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </div>
              {custom.scenes.includes("modules") && <p>遍历 27 个模块至少需要 20 秒。</p>}
            </>
          ) : (
            <p>
              {preset === "快速"
                ? "比较 CSS 和基础 WebGL2，依次测试静止、移动鼠标、滚动和组合操作。"
                : "四种渲染器交替运行 5 轮，覆盖全部 8 个场景。每场预热 10 秒、采样 60 秒，结果取中位数。"}
            </p>
          )}
          <div className="start">
            <button type="button" disabled={!duration} onClick={run}>
              开始测试
            </button>
            <span>
              {duration
                ? `采样及预热约 ${Math.floor(duration / 60)} 分 ${duration % 60} 秒`
                : "请选择渲染器和场景"}
            </span>
          </div>
          <p role="status">{status}</p>
          {report && (
            <>
              <Results report={report} />
              <button type="button" onClick={download}>
                下载 JSON
              </button>
              <button
                className="copy"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
                    message("已复制 JSON");
                  } catch {
                    message("复制失败，请下载 JSON");
                  }
                }}
              >
                复制结果
              </button>
            </>
          )}
          <footer>
            保持页面在前台，固定窗口大小，关闭录屏。测试使用临时高画质场景，结果仅保存在本页。统计基于浏览器帧回调，实际呈现帧率需在设备上核验。
          </footer>
        </>
      )}
    </main>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<QuickBench />);

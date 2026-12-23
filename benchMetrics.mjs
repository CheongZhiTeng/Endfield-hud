import { frameStats } from "./src/hud/frameStats.ts";

export function metrics(gaps, target) {
  if (!gaps.length) throw Error("No frame samples");
  const values = gaps.slice().sort((a, b) => a - b);
  const p = (q) => values[Math.ceil(values.length * q) - 1];
  const low = (q) => {
    const slow = values.slice(-Math.ceil(values.length * q));
    return (1000 * slow.length) / slow.reduce((a, b) => a + b, 0);
  };
  const { fps, p95, missed } = frameStats(gaps, target);
  const round = (n) => Math.round(n * 100) / 100;
  return {
    samples: values.length,
    fps: round(fps),
    p50: round(p(0.5)),
    p95: round(p95),
    p99: round(p(0.99)),
    worst: round(p(1)),
    low1: round(low(0.01)),
    low01: round(low(0.001)),
    latePct: round((100 * missed) / values.length),
  };
}
export function median(rows) {
  return Object.fromEntries(
    Object.keys(rows[0]).map((k) => {
      const vs = rows.map((row) => row[k]).sort((a, b) => a - b);
      const i = Math.floor(vs.length / 2);
      return [k, vs.length % 2 ? vs[i] : (vs[i] + vs[i - 1]) / 2];
    }),
  );
}
export function withinBudget({ fps, p95, low1, latePct }, target) {
  return (
    fps >= (target * 59) / 60 && p95 <= 1050 / target && low1 >= (target * 5) / 6 && latePct < 1
  );
}

// Runs only in an independent trace page. Never block on the GPU.
export function attachProbe() {
  const stats = { draws: 0, textures: 0, bytes: 0, times: [], disjoint: 0 };
  window.dialProbe = stats;
  if (!window.WebGL2RenderingContext) return;
  const proto = WebGL2RenderingContext.prototype;
  const sizes = new WeakMap();
  for (const method of ["texImage2D", "deleteTexture", "drawArrays", "drawArraysInstanced"]) {
    const original = proto[method];
    proto[method] = function (...args) {
      if (method === "texImage2D" || method === "deleteTexture") {
        const upload = method === "texImage2D";
        const tex = upload ? this.getParameter(this.TEXTURE_BINDING_2D) : args[0];
        if (tex && sizes.has(tex)) {
          stats.bytes -= sizes.get(tex);
          stats.textures--;
          sizes.delete(tex);
        }
        if (upload && tex) {
          const image = args.at(-1);
          const bytes = image.width * image.height * 4;
          sizes.set(tex, bytes);
          stats.bytes += bytes;
          stats.textures++;
        }
        return original.apply(this, args);
      }
      stats.draws++;
      if (method === "drawArrays" && args[0] === this.TRIANGLES) {
        const ext = this.getExtension("EXT_disjoint_timer_query_webgl2");
        if (ext) {
          const q = this.createQuery();
          this.beginQuery(ext.TIME_ELAPSED_EXT, q);
          queueMicrotask(() => {
            this.endQuery(ext.TIME_ELAPSED_EXT);
            let retries = 60;
            const poll = () => {
              if (this.isContextLost()) return;
              if (!this.getQueryParameter(q, this.QUERY_RESULT_AVAILABLE) && --retries > 0) {
                requestAnimationFrame(poll);
                return;
              }
              if (retries > 0 && !this.getParameter(ext.GPU_DISJOINT_EXT))
                stats.times.push(this.getQueryParameter(q, this.QUERY_RESULT) / 1e6);
              else stats.disjoint++;
              this.deleteQuery(q);
            };
            requestAnimationFrame(poll);
          });
        }
      }
      return original.apply(this, args);
    };
  }
}
export async function trace(page, action) {
  const session = await page.context().newCDPSession(page);
  const sums = {};
  const names = new Set([
    "FireAnimationFrame",
    "Layout",
    "UpdateLayoutTree",
    "Paint",
    "RasterTask",
    "DirectRenderer::DrawFrame",
    "Display::DrawAndSwap",
    "LayerTreeHost::DoUpdateLayers",
    "SoftwareRenderer::DoDrawQuad",
    "FramePresented",
    "DrawFrame",
  ]);
  session.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value) {
      if (!names.has(event.name)) continue;
      sums[event.name] ??= { count: 0, ms: 0 };
      const item = sums[event.name];
      item.count++;
      item.ms += (event.dur ?? 0) / 1000;
    }
  });
  await session.send("Tracing.start", {
    categories: "devtools.timeline,cc,viz,disabled-by-default-devtools.timeline.frame",
    transferMode: "ReportEvents",
  });
  const before = await page.evaluate(() => {
    const stats = window.dialProbe;
    stats.times.length = stats.disjoint = 0;
    return stats.draws;
  });
  await action();
  const stats = await page.evaluate(() => window.dialProbe);
  const done = new Promise((resolve) => session.once("Tracing.tracingComplete", resolve));
  await session.send("Tracing.end");
  await done;
  await session.detach();
  return {
    events: sums,
    draws: stats.draws - before,
    textureCount: stats.textures,
    rgbaBytes: stats.bytes,
    gpuMs: stats.times.length ? metrics(stats.times, 60).p50 : null,
    disjoint: stats.disjoint,
  };
}

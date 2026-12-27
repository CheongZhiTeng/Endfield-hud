import { metrics } from "./src/hud/benchStats.ts";

export { median, metrics, withinBudget } from "./src/hud/benchStats.ts";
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

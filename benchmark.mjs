// Run against production assets in an isolated browser profile, outside the test suite.
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { frameStats } from "./src/hud/frameMonitor.ts";

const webgl = process.argv.includes("--webgl2");
const ready =
  '.hud[data-intro="false"][data-low="false"][data-ambient="true"] ' +
  (webgl ? '.dial-face[data-renderer="webgl2"] canvas' : ".glint");

const server = await preview({ preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    headless: process.argv.includes("--headless"),
    executablePath:
      process.env.CHROMIUM_PATH ??
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  });
  const session = await browser.newBrowserCDPSession();
  const { gpu } = await session.send("SystemInfo.getInfo");
  console.log("Chromium", browser.version(), "1920×1080, DPR 1, High", {
    dial: webgl ? "WebGL2" : "CSS",
    compositing: gpu.featureStatus?.gpu_compositing,
    raster: gpu.featureStatus?.rasterization,
  });
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });
  await page.goto(server.resolvedUrls.local[0] + (webgl ? "?renderer=webgl2" : ""));
  await page.waitForSelector(".stage");
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("endfield-appearance");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("preferences", "readwrite");
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => resolve();
          tx.objectStore("preferences").put({ quality: "high" }, "display");
          db.close();
        };
      }),
  );
  const results = [];
  for (const scenario of ["idle", "pointer", "wheel"]) {
    await page.reload();
    await page.waitForSelector(ready);
    await page.waitForTimeout(1000);
    const gaps = await page.evaluate(
      async ({ mode, webgl }) => {
        const hud = document.querySelector(".hud");
        const menu = hud.querySelector(".viewport");
        const stage = hud.querySelector(".stage");
        const face = hud.querySelector(".dial-face");
        const intervals = [];
        const start = await new Promise(requestAnimationFrame);
        let last = start;
        let previousOffset = 0;
        let scrolled = false;
        while (last - start < 8000) {
          if (
            document.hidden ||
            hud.dataset.low !== "false" ||
            (face.dataset.renderer === "webgl2") !== webgl
          )
            throw Error("Interrupted sample");
          const t = (last - start) / 1000;
          if (mode === "pointer") {
            hud.dispatchEvent(
              new PointerEvent("pointermove", {
                pointerType: "mouse",
                clientX: innerWidth * (0.5 + 0.37 * Math.sin(3 * t)),
                clientY: innerHeight * (0.5 + 0.32 * Math.cos(2 * t)),
              }),
            );
          } else if (mode === "wheel") {
            const offset = 360 * (1 - Math.cos(t * Math.PI));
            menu.dispatchEvent(
              new WheelEvent("wheel", {
                deltaY: offset - previousOffset,
                cancelable: true,
                bubbles: true,
              }),
            );
            previousOffset = offset;
            scrolled ||= menu.dataset.fadeTop === "true";
          }
          const now = await new Promise(requestAnimationFrame);
          intervals.push(now - last);
          last = now;
        }
        if (mode === "pointer" && !stage.style.translate) throw Error("Camera did not move");
        if (mode === "wheel" && !scrolled) throw Error("Menu did not scroll");
        return intervals;
      },
      { mode: scenario, webgl },
    );
    const { fps, p95, missed } = frameStats(gaps, 60);
    results.push({
      scenario,
      fps: fps.toFixed(1),
      p95_ms: p95.toFixed(2),
      samples: gaps.length,
      "over 25 ms": missed,
      "over 12.5 ms": frameStats(gaps, 120).missed,
    });
  }
  console.table(results);

  // Observe the layer tree separately so the inspector cannot skew frame timings.
  if (process.argv.includes("--layers")) {
    await page.reload();
    await page.waitForSelector(ready);
    const inspector = await page.context().newCDPSession(page);
    let painted = [];
    inspector.on("LayerTree.layerTreeDidChange", ({ layers }) => {
      painted = layers?.filter((layer) => layer.drawsContent && layer.width && layer.height) ?? [];
    });
    await inspector.send("LayerTree.enable");
    await page.mouse.move(1600, 180);
    await page.waitForTimeout(2000);
    await inspector.detach();
    if (!(await page.locator(ready).isVisible())) throw Error("Renderer changed during inspection");
    if (!painted.length) throw Error("Missing compositor layer tree");
    const area = painted.reduce((total, layer) => total + layer.width * layer.height, 0);
    console.log(
      "Tilted HUD, content layers:",
      painted.length,
      "sum of layer bounds (MP, not VRAM):",
      (area / 1e6).toFixed(2),
    );
  }
} finally {
  await browser?.close();
  await server.close();
}

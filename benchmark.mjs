import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { attachProbe, median, metrics, trace, withinBudget } from "./benchMetrics.mjs";
// Isolated browser profile, production assets, no telemetry or external modules.
import { requireGPU, requireScreen, screenProbe } from "./hardware.mjs";
import { soak } from "./soak.mjs";
import {
  scenarios as allScenarios,
  quickSeconds,
  renderers,
  sample,
  selector,
} from "./src/hud/benchmark.ts";

import { moduleRegistry } from "./src/hud/registry.ts";

const moduleIds = moduleRegistry.map((item) => item.id);
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const suite = option("suite", "quick");
const full = suite === "full";
const width = Number(option("width", 1920)),
  height = Number(option("height", width === 2560 ? 1440 : width === 3840 ? 2160 : 1080));
const target = Number(option("target", width === 2560 ? 120 : 60));
const duration = Number(option("seconds", suite === "stress" ? 1800 : full ? 60 : 8)) * 1000;
const warm = Number(option("warmup", suite === "stress" ? 0 : full ? 10 : 1)) * 1000;
const secondsFor = (scenario) =>
  Math.max(
    scenario === "modules" ? 20000 : 0,
    suite === "quick" && !option("seconds") ? quickSeconds[scenario] * 1000 : duration,
  );
const runs = Number(option("runs", full ? 5 : 1));
const modes = flag("compare")
  ? renderers
  : flag("pair")
    ? renderers.slice(0, 2)
    : [option("renderer", flag("webgl2") ? "webgl2" : "css")];
if (
  (flag("compare") && flag("pair")) ||
  !["quick", "full", "stress"].includes(suite) ||
  !modes.every((r) => renderers.includes(r)) ||
  ![width, height, runs, duration].every((x) => Number.isSafeInteger(x) && x > 0) ||
  !(warm >= 0 && Number.isFinite(warm)) ||
  ![60, 120, 144, 165, 240].includes(target)
)
  throw Error("Invalid benchmark options");
const scenarios = full ? [...allScenarios] : allScenarios.slice(0, 4);
const only = option("scenario");
if (only) {
  if (suite === "stress" || !allScenarios.includes(only)) throw Error("Invalid benchmark scenario");
  scenarios.splice(0, scenarios.length, only);
}
const server = await preview({ preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
const output = {
  suite,
  build: readFileSync("dist/index.html", "utf8").match(/assets\/(index-[^"]+\.js)/)?.[1],
  status: "running",
  modes,
  width,
  height,
  target,
  runs,
  warm,
  hardwareRequested: flag("hardware"),
  duration: suite === "stress" || full || option("seconds") ? duration : undefined,
  scenarioMs:
    suite === "stress"
      ? undefined
      : Object.fromEntries(scenarios.map((scene) => [scene, secondsFor(scene)])),
  samples: [],
  summary: [],
  diagnostics: {},
  stress: [],
  hardwareCertified: false,
};
function save() {
  const file = option("json");
  if (file) writeFileSync(file, JSON.stringify(output, null, 2));
}
async function launch(mode, probe = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
    locale: "en-US",
  });
  await page
    .context()
    .route("**/*", (route) =>
      new URL(route.request().url()).origin === new URL(server.resolvedUrls.local[0]).origin
        ? route.continue()
        : route.abort(),
    );
  if (probe) await page.addInitScript(attachProbe);
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.goto(server.resolvedUrls.local[0] + (mode === "css" ? "" : `?renderer=${mode}`));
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
          tx.objectStore("preferences").put({ quality: "high", sensor: "touch" }, "display");
          db.close();
        };
      }),
  );
  return page;
}
async function prepare(page, mode, scenario) {
  const mobile = scenario === "mobile";
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width, height });
  await page.reload();
  await page.waitForSelector(selector(mode));
  const notice = page.locator(".notice-button");
  if (await notice.isVisible()) await notice.click();
  if (scenario === "data") {
    await page.locator('.secondary [data-id="003"]').click();
    await page.locator("#tool-heading").waitFor();
    await page.locator(".workspace .bar .action").click();
    // Supplying the title last starts a single auto-save. Let it finish
    // before closing the editor so a slow frame cannot swallow the click.
    await page.locator("#field-note").fill("Local sample");
    await page.locator("#field-title").fill("Benchmark note");
    await page
      .locator(".editor .hint")
      .filter({ hasText: /\bSaved$/ })
      .waitFor();
    await page.locator(".editor button[type=submit]").evaluate((button) => button.click());
    await page.locator(".row-title").filter({ hasText: "Benchmark note" }).waitFor();
  }
  if (scenario === "settings") {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Display", exact: true }).click();
  }
}
async function response(page) {
  return page.evaluate(async () => {
    const hud = document.querySelector(".hud"),
      stage = hud.querySelector(".stage"),
      samples = [];
    const rotated = hud.dataset.rotated === "true";
    const depth = hud.classList.contains("compact") ? 0.52 : 1;
    for (const x of [0.75, -0.75, 0.75, -0.75, 0.75]) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const start = parseFloat(stage.style.translate) || 0,
        target = x * 27 * depth,
        at = performance.now();
      hud.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerType: "mouse",
          clientX: (innerWidth * (rotated ? 1 : 1 + x)) / 2,
          clientY: (innerHeight * (rotated ? 1 + x : 1)) / 2,
        }),
      );
      const dispatchMs = performance.now() - at;
      const fraction = () => ((parseFloat(stage.style.translate) || 0) - start) / (target - start);
      const first = fraction();
      while (fraction() < 0.9 && performance.now() - at < 3000)
        await new Promise(requestAnimationFrame);
      if (fraction() < 0.9) throw Error("Camera response timed out");
      samples.push({ dispatchMs, first, t90: performance.now() - at });
    }
    return samples;
  });
}
try {
  browser = await chromium.launch({
    headless: flag("headless"),
    args: flag("hardware") ? ["--start-fullscreen"] : [],
    channel:
      flag("hardware") && !process.env.CHROMIUM_PATH && !existsSync("/usr/bin/chromium")
        ? "chrome"
        : undefined,
    executablePath:
      process.env.CHROMIUM_PATH ??
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  });
  const session = await browser.newBrowserCDPSession();
  const { gpu } = await session.send("SystemInfo.getInfo");
  output.device = {
    browser: browser.version(),
    compositing: gpu.featureStatus?.gpu_compositing,
    raster: gpu.featureStatus?.rasterization,
    webgl: gpu.featureStatus?.webgl2 ?? gpu.featureStatus?.webgl,
    renderer: gpu.auxAttributes?.glRenderer,
  };
  console.log(output.device, { width, height, target });
  if (flag("hardware")) {
    if (flag("headless")) throw Error("Hardware runs require a visible browser");
    requireGPU(output.device);
    output.display = await screenProbe(browser);
    requireScreen(output.display, width, height, target);
  }
  for (let round = 0; round < runs; round++)
    for (const mode of round % 2 ? modes.toReversed() : modes) {
      const page = await launch(mode);
      if (suite === "stress") {
        await page.reload();
        if (warm) await page.waitForTimeout(warm);
        await soak(
          page,
          selector(mode),
          (snapshot) => {
            output.stress.push({ round: round + 1, mode, ...snapshot });
            save();
          },
          duration,
        );
        await page.close();
        continue;
      }
      for (const scenario of scenarios) {
        await prepare(page, mode, scenario);
        if (warm) await page.waitForTimeout(warm);
        // Bound the sampling interval for matching an external presentation trace.
        const startUTC = new Date().toISOString();
        const { gaps, visited } = await page.evaluate(sample, {
          scenario,
          mode,
          length: secondsFor(scenario),
          ids: moduleIds,
        });
        const row = {
          round: round + 1,
          mode,
          scenario,
          startUTC,
          endUTC: new Date().toISOString(),
          ...metrics(gaps, target),
        };
        if (scenario === "modules") row.visited = visited;
        if (flag("raw")) row.gaps = gaps;
        output.samples.push(row);
        console.log(JSON.stringify({ ...row, gaps: undefined }));
        save();
      }
      await page.close();
    }
  if (suite !== "stress")
    for (const mode of modes) {
      for (const scenario of scenarios) {
        const rows = output.samples
          .filter((row) => row.mode === mode && row.scenario === scenario)
          .map(({ mode, scenario, round, startUTC, endUTC, gaps, ...stats }) => stats);
        const med = median(rows);
        output.summary.push({ mode, scenario, ...med, callbackBudget: withinBudget(med, target) });
      }
      if (!flag("trace") && !flag("layers")) continue;
      const page = await launch(mode, flag("trace"));
      await prepare(page, mode, "idle");
      const info = {};
      output.diagnostics[mode] = info;
      if (flag("trace")) {
        info.response = await response(page);
        info.trace = await trace(page, () =>
          page.evaluate(sample, { scenario: "combined", mode, length: 4000 }),
        );
      }
      if (flag("layers")) {
        const inspector = await page.context().newCDPSession(page);
        let painted = [];
        inspector.on("LayerTree.layerTreeDidChange", ({ layers }) => {
          painted = layers?.filter((l) => l.drawsContent && l.width && l.height) ?? [];
        });
        await inspector.send("LayerTree.enable");
        await page.mouse.move((width * 5) / 6, height / 6);
        await page.waitForTimeout(2000);
        await inspector.detach();
        if (!painted.length || !(await page.locator(selector(mode)).isVisible()))
          throw Error("Missing compositor layers");
        info.layers = painted.length;
        info.megapixels = painted.reduce((n, l) => n + l.width * l.height, 0) / 1e6;
      }
      console.log(mode, JSON.stringify(info));
      save();
      await page.close();
    }
  console.table(output.summary);
  output.status = "completed";
  save();
} catch (error) {
  output.status = output.samples.length || output.stress.length ? "interrupted" : "blocked";
  output.error = error.message;
  save();
  throw error;
} finally {
  await browser?.close();
  await server.close();
}

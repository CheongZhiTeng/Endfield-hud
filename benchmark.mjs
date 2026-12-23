// Isolated browser profile, production assets, no telemetry or external modules.
import { existsSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { attachProbe, median, metrics, trace, withinBudget } from "./benchMetrics.mjs";
import { soak } from "./soak.mjs";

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
const runs = Number(option("runs", full ? 5 : 1));
const renderers = ["css", "webgl2", "webgl2-full", "webgl2-transfer"];
const modes = flag("compare") ? renderers : [option("renderer", flag("webgl2") ? "webgl2" : "css")];
if (
  !["quick", "full", "stress"].includes(suite) ||
  !modes.every((r) => renderers.includes(r)) ||
  ![width, height, runs, duration].every((x) => Number.isSafeInteger(x) && x > 0) ||
  !(warm >= 0 && Number.isFinite(warm)) ||
  ![60, 120, 144, 165, 240].includes(target)
)
  throw Error("Invalid benchmark options");
const scenarios = ["idle", "pointer", "wheel", "combined"];
const extended = ["modules", "settings", "data", "mobile"];
if (full) scenarios.push(...extended);
const only = option("scenario");
if (only) {
  if (suite === "stress" || ![...scenarios, ...extended].includes(only))
    throw Error("Invalid benchmark scenario");
  scenarios.splice(0, scenarios.length, only);
}
const server = await preview({ preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
const output = {
  suite,
  width,
  height,
  target,
  runs,
  warm,
  duration,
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
function selector(mode) {
  const control = {
    css: ".glint",
    webgl2: '.dial-face[data-renderer="webgl2"] canvas',
    "webgl2-full": '.instrument[data-surface="direct"] canvas',
    "webgl2-transfer": '.instrument[data-surface="transfer"] canvas',
  };
  return `.hud[data-intro="false"][data-low="false"][data-ambient="true"] ${control[mode]}`;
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
    await page.locator("#field-title").fill("Benchmark note");
    await page.locator("#field-note").fill("Local sample");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".row-title").first().waitFor();
  }
  if (scenario === "settings") {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Display", exact: true }).click();
  }
}
// Executed inside the benchmark page. No per-frame round trips over CDP.
async function sample({ scenario, mode, length, ids }) {
  const hud = document.querySelector(".hud"),
    menu = hud.querySelector(".viewport"),
    stage = hud.querySelector(".stage");
  const face = hud.querySelector(".dial-face"),
    ring = hud.querySelector(".instrument");
  const gaps = [];
  const startingPose = stage.style.translate;
  let moduleIndex = 0;
  const visited = new Set();
  let previous = 0,
    scrolled = false,
    action = -1,
    selectModule = false,
    activeTouch = false;
  const begin = await new Promise(requestAnimationFrame);
  let last = begin;
  while (last - begin < length) {
    const actual =
      ring.dataset.surface === "transfer"
        ? "webgl2-transfer"
        : (ring.dataset.renderer ?? face.dataset.renderer ?? "css");
    if (document.hidden || hud.dataset.low !== "false" || actual !== mode)
      throw Error("Interrupted or fallback sample");
    const t = (last - begin) / 1000;
    if (scenario === "pointer" || scenario === "combined" || scenario === "mobile") {
      const touch = scenario === "mobile";
      hud.dispatchEvent(
        new PointerEvent(touch && !activeTouch ? "pointerdown" : "pointermove", {
          isPrimary: true,
          pointerId: 5,
          pointerType: touch ? "touch" : "mouse",
          clientX: innerWidth * (0.5 + 0.37 * Math.sin(3 * t)),
          clientY: innerHeight * (0.5 + 0.32 * Math.cos(2 * t)),
        }),
      );
      activeTouch = touch;
    }
    if (scenario === "wheel" || scenario === "combined") {
      const offset = 360 * (1 - Math.cos(t * Math.PI));
      menu.dispatchEvent(
        new WheelEvent("wheel", { deltaY: offset - previous, cancelable: true, bubbles: true }),
      );
      previous = offset;
      scrolled ||= menu.dataset.fadeTop === "true";
    }
    if (Math.floor(t * 2) !== action) {
      action = Math.floor(t * 2);
      if (scenario === "modules") {
        selectModule = true;
      }
      if (scenario === "data" || scenario === "settings") {
        const field =
          scenario === "data"
            ? document.querySelector('input[aria-label="Search"]')
            : (document.querySelector('input[aria-label="Background brightness"]') ??
              document.querySelector('dialog input[type="range"]'));
        if (!field || field.disabled) throw Error(`Missing benchmark field for ${scenario}`);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
          field,
          scenario === "data" ? (action % 2 ? "note" : "") : String(80 + (action % 20)),
        );
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    if (scenario === "modules" && selectModule) {
      const id = ids[moduleIndex];
      const button = menu.querySelector(`.secondary button[data-id="${id}"]:enabled`);
      if (button) {
        button.click();
        visited.add(id);
        moduleIndex = (moduleIndex + 1) % ids.length;
        selectModule = false;
      } else {
        const active = menu.querySelectorAll("button:enabled");
        // The last row has only a left tile. Down from the right would stay put.
        const lastButton = active[active.length - 2];
        lastButton.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: moduleIndex === 0 ? "Home" : "ArrowDown",
            bubbles: true,
          }),
        );
      }
    }
    const now = await new Promise(requestAnimationFrame);
    gaps.push(now - last);
    last = now;
  }
  if (scenario === "modules" && length >= 20000 && visited.size !== ids.length)
    throw Error(`Incomplete module traversal: ${visited.size}`);
  if (activeTouch)
    window.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", pointerId: 5 }));
  if (
    (scenario === "pointer" || scenario === "combined" || scenario === "mobile") &&
    stage.style.translate === startingPose
  )
    throw Error("Camera did not respond");
  if ((scenario === "wheel" || scenario === "combined") && !scrolled)
    throw Error("Menu did not scroll");
  return { gaps, visited: visited.size };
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
    renderer: gpu.auxAttributes?.glRenderer,
  };
  console.log(output.device, { width, height, target });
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
        const { gaps, visited } = await page.evaluate(sample, {
          scenario,
          mode,
          length: duration,
          ids: moduleIds,
        });
        const row = { round: round + 1, mode, scenario, ...metrics(gaps, target) };
        if (scenario === "modules") row.visited = visited;
        if (flag("raw")) row.gaps = gaps;
        output.samples.push(row);
        console.log(JSON.stringify(row));
        save();
      }
      await page.close();
    }
  if (suite !== "stress")
    for (const mode of modes) {
      for (const scenario of scenarios) {
        const rows = output.samples
          .filter((row) => row.mode === mode && row.scenario === scenario)
          .map(({ mode, scenario, round, gaps, ...stats }) => stats);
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
  save();
} finally {
  await browser?.close();
  await server.close();
}

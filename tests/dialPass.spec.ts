import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 960, height: 640 }, reducedMotion: "no-preference" });

test("an unavailable WebGL2 context keeps the original live artwork", async ({ page }) => {
  await page.addInitScript(() => {
    const prototype = HTMLCanvasElement.prototype;
    prototype.getContext = new Proxy(prototype.getContext, {
      apply(target, receiver, args) {
        if (args[0] !== "webgl2") return Reflect.apply(target, receiver, args);
        document.documentElement.dataset.attempted = "true";
        return null;
      },
    });
  });
  await page.goto("/?renderer=webgl2");
  await expect(page.locator("html")).toHaveAttribute("data-attempted", "true");
  await expect(page.locator(".dial-face canvas")).toHaveCount(0);
  await expect(page.locator(".terrain")).toHaveCSS("animation-name", "survey");
  await expect(page.locator(".glint")).toBeVisible();
});

test("WebGL2 draws the dial, recovers after loss and yields to reduced motion", async ({
  page,
}) => {
  await page.goto("/?renderer=webgl2");
  const available = await page.evaluate(
    () => !!document.createElement("canvas").getContext("webgl2"),
  );
  test.skip(!available, "No WebGL2 implementation on this browser");
  const face = page.locator(".dial-face");
  const canvas = face.locator("canvas");
  await expect(face).toHaveAttribute("data-renderer", "webgl2", { timeout: 10000 });
  await expect(page.locator(".terrain")).toBeHidden();
  await expect(page.locator(".glint")).toBeHidden();
  await expect(canvas).toBeVisible();
  // Inspect the output in the same animation frame, before the browser discards it.
  const pixels = await canvas.evaluate(
    (node) =>
      new Promise<number[]>((resolve) => {
        const gl = (node as HTMLCanvasElement).getContext("webgl2");
        if (!gl) throw Error("Missing WebGL2 context");
        requestAnimationFrame(() => {
          const data = new Uint8Array(4);
          const alpha = (x: number, y: number) => {
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
            return Number(data[3]);
          };
          resolve([alpha(0, 0), alpha(gl.drawingBufferWidth / 2, gl.drawingBufferHeight / 2)]);
        });
      }),
  );
  expect(pixels[0]).toBe(0);
  expect(pixels[1]).toBeGreaterThan(0);
  const extension = await canvas.evaluateHandle((node) =>
    (node as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context"),
  );
  if (await extension.evaluate((ext) => !!ext)) {
    await extension.evaluate((ext) => ext?.loseContext());
    await expect(page.locator(".terrain")).toBeVisible();
    await expect(page.locator(".glint")).toBeVisible();
    await expect(canvas).toBeHidden();
    await extension.evaluate((ext) => ext?.restoreContext());
    await expect(canvas).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".hud")).toHaveAttribute("data-rotated", "true");
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
  await expect(page.locator(".terrain")).toBeVisible();
  await expect(page.locator(".terrain")).toHaveCSS("animation-name", "none");
});

test("full ring uses one canvas and 65 sprite instances, and restores CSS on loss", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!window.WebGL2RenderingContext) return;
    const api = WebGL2RenderingContext.prototype;
    const original = api.drawArraysInstanced;
    api.drawArraysInstanced = function (mode, first, count, instances) {
      if (this.canvas instanceof HTMLCanvasElement)
        this.canvas.dataset.instances = String(instances);
      original.call(this, mode, first, count, instances);
    };
  });
  await page.goto("/?renderer=webgl2-full");
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))));
  const ring = page.locator(".instrument");
  const canvas = ring.locator("canvas");
  await expect(ring).toHaveAttribute("data-renderer", "webgl2-full", { timeout: 15000 });
  await expect(canvas).toHaveAttribute("data-instances", "65");
  await expect(ring.locator(".orbit").first()).toBeHidden();
  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  await expect(page.locator(".secondary [data-id='002']")).toHaveAttribute("aria-pressed", "true");
  const ext = await canvas.evaluateHandle((node) =>
    (node as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context"),
  );
  if (await ext.evaluate((x) => !!x)) {
    await ext.evaluate((x) => x?.loseContext());
    await expect(ring.locator(".orbit").first()).toBeVisible();
    await ext.evaluate((x) => x?.restoreContext());
    await expect(canvas).toBeVisible();
  }
});

test("transferred ring survives rotation and the 240 Hz meter leaves effects enabled", async ({
  page,
}) => {
  await page.goto("/?renderer=webgl2-transfer&perf=240");
  test.skip(
    !(await page.evaluate(
      () =>
        typeof OffscreenCanvas !== "undefined" && !!new OffscreenCanvas(1, 1).getContext("webgl2"),
    )),
  );
  const surface = page.locator('.instrument[data-surface="transfer"] canvas');
  await expect(surface).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#frame-monitor")).toContainText("FPS / 240 · P95");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".hud")).toHaveAttribute("data-rotated", "true");
  await expect(page.locator(".hud")).toHaveAttribute("data-low", "false");
  await expect(surface).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(surface).toHaveCount(0);
  await expect(page.locator(".terrain")).toBeVisible();
});

test("missing canvas transfer keeps the CSS ring active", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "transferControlToOffscreen", {
      value: undefined,
    });
  });
  await page.goto("/?renderer=webgl2-transfer");
  await page.waitForSelector('.hud[data-intro="false"]');
  await expect(page.locator(".instrument canvas")).toHaveCount(0);
  await expect(page.locator(".orbit").first()).toBeVisible();
  await expect(page.locator(".terrain")).toHaveCSS("animation-name", "survey");
});

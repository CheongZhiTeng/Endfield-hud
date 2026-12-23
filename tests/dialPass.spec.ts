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

import { expect, type Page, test } from "@playwright/test";

const stress = process.env.HUD_GPU_STRESS === "1";
test.use({
  viewport: { width: 360, height: 640 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: stress ? 3 : 2,
});

// DOM visibility alone passes even when Chromium has dropped raster tiles.
// Decode the actual browser screenshot and check for ink on each card as
// well as bright content on the dark clock, profile and foreground panel.
async function checkPaint(page: Page) {
  const png = await page.screenshot({ scale: "css" });
  const failures = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("No screenshot context");
    ctx.drawImage(image, 0, 0);
    const view = window.visualViewport;
    const scale = view?.scale ?? 1;
    const errors: string[] = [];
    const check = (selector: string, minimum: number, ink = false) => {
      const nodes = document.querySelectorAll(selector);
      if (!nodes.length) errors.push(selector);
      for (const node of nodes) {
        const { x, y, width, height } = node.getBoundingClientRect();
        const data = ctx.getImageData(
          (x - (view?.offsetLeft ?? 0)) * scale,
          (y - (view?.offsetTop ?? 0)) * scale,
          width * scale,
          height * scale,
        ).data;
        let light = 0,
          dark = 0;
        for (let i = 0; i < data.length; i += 4) {
          const green = data[i + 1] ?? 0;
          if (green > 140) light++;
          if (green < 85) dark++;
        }
        if (light < (minimum * data.length) / 4 || (ink && dark < (0.035 * data.length) / 4))
          errors.push(node.getAttribute("data-id") ?? selector);
      }
    };
    check(".surface:enabled", 0.42);
    check(".surface:enabled + .caption .glyph", 0.06, true);
    check(".clock strong", 0.05);
    check(".clock span", 0.025);
    check(".profile strong", 0.01);
    if (document.querySelector(".settings")) {
      check(".settings button[type=submit]", 0.45);
      check(".settings-body", 0.008);
    } else check(".player .load", 0.6);
    return errors;
  }, png.toString("base64"));
  if (failures.length)
    await test.info().attach("missing-pixels", { body: png, contentType: "image/png" });
  expect(failures).toEqual([]);
}

for (const mode of ["css", "webgl2"]) {
  test(`mobile ${mode} keeps HUD pixels through motion and settings`, async ({ page }) => {
    if (stress) test.setTimeout(240_000);
    await page.goto(mode === "css" ? "/" : "/?renderer=webgl2");
    await page.getByRole("button", { name: "Use touch" }).tap();
    await expect(page.locator(".modules button:enabled")).toHaveCount(10);
    await expect(page.locator(".player .load")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(980);
    expect(await page.evaluate(() => visualViewport?.scale)).toBeCloseTo(360 / 980, 3);
    if (
      mode === "webgl2" &&
      (await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")))
    )
      await expect(page.locator(".dial-face")).toHaveAttribute("data-renderer", "webgl2", {
        timeout: 10000,
      });
    await checkPaint(page);
    if (mode === "css") {
      const track = page.locator(".instrument > .tick-track");
      await expect(track.locator(".tick-strip")).toHaveCount(12);
      await expect(page.locator(".stage")).toHaveCSS("will-change", "transform");
      const phase = await track.evaluate((node) => getComputedStyle(node).transform);
      await expect(track).not.toHaveCSS("transform", phase);
    }
    await page.touchscreen.tap(160, 18);
    await expect(page.locator(".stage")).not.toHaveCSS("rotate", "none");
    await checkPaint(page);
    await page.getByRole("button", { name: "Settings" }).tap();
    for (const name of ["Profile", "Data", "Motion"]) {
      await page.getByRole("button", { name, exact: true }).tap();
      await page
        .locator(".settings-body")
        .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      await checkPaint(page);
    }
    await page.getByRole("button", { name: "Cancel" }).tap();
    await checkPaint(page);
    await expect(page.locator("#render-monitor")).toHaveCount(0);
  });
}

test("visual viewport changes keep rotation, controls, menu and dialog in the same frame", async ({
  page,
}) => {
  await page.goto("/?debug=render");
  const fit = await page.evaluate(() => window.visualViewport?.scale ?? 1);
  const layoutHeight = await page.evaluate(() => innerHeight);
  await page.getByRole("button", { name: "Use touch" }).tap();
  await expect(page.locator("#render-monitor")).toContainText("hit 14/14");
  await page.locator(".viewport button:enabled").first().focus();
  await page.keyboard.press("End");
  await expect(page.locator(".viewport")).toHaveAttribute("data-fade-bottom", "false");
  await page.getByRole("button", { name: "Settings" }).tap();
  const hud = page.locator(".hud");
  async function change(height: number, top: number, scale = fit) {
    await page.evaluate(
      ({ height, top, scale }) => {
        const view = window.visualViewport;
        if (!view) throw Error("Missing viewport");
        Object.defineProperties(view, {
          width: {
            configurable: true,
            value: document.documentElement.clientWidth * (scale < 1 ? 1 : 0.5),
          },
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: top },
          scale: { configurable: true, value: scale },
        });
        view.dispatchEvent(new Event("resize"));
        view.dispatchEvent(new Event("scroll"));
      },
      { height, top, scale },
    );
  }
  await change(900, 75);
  await expect(hud).toHaveCSS("height", "900px");
  await expect(hud).toHaveCSS("top", "75px");
  await expect(hud).toHaveAttribute("data-rotated", "true");
  const dialog = await page.locator(".settings").boundingBox();
  if (!dialog) throw Error("No dialog");
  expect(dialog.y + dialog.height / 2).toBeCloseTo(75 + 900 / 2 + (12 * 900) / 1536, 0);
  await change(320, 120, 2);
  await expect(hud).toHaveCSS("height", `${layoutHeight}px`);
  await expect(hud).toHaveCSS("top", "0px");
  await change(layoutHeight, 0);
  await page.getByRole("button", { name: "Cancel" }).tap();
  await expect(page.locator(".viewport")).toHaveAttribute("data-fade-bottom", "false");
  await expect(page.locator("#render-monitor")).toContainText("hit 13/13");
});

test("the desktop-width viewport stays fitted after turning a phone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use touch" }).tap();
  const hud = page.locator(".hud");
  await expect(hud).toHaveAttribute("data-rotated", "true");
  await page.setViewportSize({ width: 640, height: 360 });
  await expect(hud).toHaveAttribute("data-rotated", "false");
  expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(980);
  expect(await page.evaluate(() => visualViewport?.scale)).toBeCloseTo(640 / 980, 3);
  await page.getByRole("button", { name: "Tasks", exact: true }).tap();
  await expect(page.locator("#tool-heading")).toHaveText("Tasks");
});

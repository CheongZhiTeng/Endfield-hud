import { expect, type Page, test } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
async function sensor(page: Page, beta: number, gamma: number) {
  await page.evaluate(
    ([beta, gamma]) =>
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { beta, gamma })),
    [beta, gamma] as const,
  );
}
test("motion permission is requested by a gesture, survives reload and can be recalibrated", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
      value: async () => {
        sessionStorage.setItem("asked", "yes");
        return "granted";
      },
    });
  });
  await page.goto("/");
  await expect(button(page, "Enable motion")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("asked"))).toBeNull();
  await button(page, "Enable motion").tap();
  await expect(button(page, "Choose audio")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("asked"))).toBe("yes");
  await sensor(page, 0, 0);
  await sensor(page, 12, 6);
  const stage = page.locator(".stage");
  await expect(stage).not.toHaveCSS("rotate", "none");
  await button(page, "Settings").tap();
  await button(page, "Display").tap();
  await button(page, "Calibrate").tap();
  await button(page, "Apply").tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Choose audio")).toBeVisible();
  await sensor(page, 12, 6);
  await expect(stage).toHaveCSS("rotate", "none");
  await sensor(page, 23, 6);
  await expect(stage).not.toHaveCSS("rotate", "none");
  await page.reload();
  await expect(button(page, "Choose audio")).toBeVisible();
  await sensor(page, 0, 0);
  await sensor(page, 8, 0);
  await expect(stage).not.toHaveCSS("rotate", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await sensor(page, 30, 10);
  await expect(stage).toHaveCSS("rotate", "none");
});
for (const mode of ["denied", "unavailable", "silent", "interrupted"]) {
  test(`${mode} sensor falls back to touch and retains the last pose`, async ({ page }) => {
    await page.addInitScript((mode) => {
      if (mode === "unavailable")
        Object.defineProperty(window, "DeviceOrientationEvent", { value: undefined });
      else
        Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
          value: async () => (mode === "denied" ? "denied" : "granted"),
        });
    }, mode);
    await page.goto("/");
    if (mode !== "unavailable") await button(page, "Enable motion").tap();
    await expect(button(page, "Choose audio")).toBeVisible();
    if (mode === "interrupted") {
      await sensor(page, 0, 0);
      await sensor(page, 12, 4);
      await page.waitForTimeout(3300);
      await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
    }
    if (mode === "silent") await page.waitForTimeout(3200);
    // The portrait gutter stays outside the scaled desktop controls.
    await page.touchscreen.tap(80, 22);
    const stage = page.locator(".stage");
    await expect(stage).not.toHaveCSS("rotate", "none");
    await page.waitForTimeout(800);
    const rotation = await stage.evaluate((el) => getComputedStyle(el).rotate);
    await page.waitForTimeout(150);
    await expect(stage).toHaveCSS("rotate", rotation);
    await page.reload();
    await expect(button(page, "Choose audio")).toBeVisible();
  });
}
test("settings stay in the dial and return to the selected preview", async ({ page }) => {
  await page.goto("/");
  await button(page, "Use touch").tap();
  await button(page, "Tasks").tap();
  await button(page, "Settings").tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".hud")).toHaveAttribute("data-rotated", String(width < height));
    // A landscape-to-landscape resize keeps the same rotation attribute.
    await expect
      .poll(() =>
        page
          .locator(".dial-face")
          .evaluate((el) =>
            Math.round(el.getBoundingClientRect().x + el.getBoundingClientRect().width / 2),
          ),
      )
      .toBeGreaterThan(width * 0.4);
    const box = await dialog.boundingBox();
    const dial = await page.locator(".dial-face").boundingBox();
    if (!box || !dial) throw Error("Missing dial");
    expect(box.x).toBeGreaterThan(dial.x);
    expect(box.y).toBeGreaterThan(dial.y);
    expect(box.x + box.width).toBeLessThan(dial.x + dial.width);
    expect(box.y + box.height).toBeLessThan(dial.y + dial.height);
  }
  await button(page, "Display").click();
  await page.getByLabel("Graphics quality").selectOption("low");
  await button(page, "Apply").click();
  await expect(page.locator(".hud")).toHaveAttribute("data-low", "true");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
});

test("a continuous touch moves the camera past the initial contact point", async ({ page }) => {
  await page.goto("/");
  await button(page, "Use touch").tap();
  await expect(button(page, "Choose audio")).toBeVisible();
  const session = await page.context().newCDPSession(page);
  const stage = page.locator(".stage");
  const point = async (type: "touchStart" | "touchMove", x: number) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y: 260 }] });
  await point("touchStart", 95);
  await page.waitForTimeout(650);
  const initial = await stage.evaluate((el) => el.style.translate);
  for (const x of [140, 170, 205, 242, 280]) await point("touchMove", x);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect
    .poll(() => stage.evaluate((el) => Number.parseFloat(el.style.translate.split(" ")[1] ?? "0")))
    .toBeLessThan(-2);
  expect(Number.parseFloat(initial.split(" ")[1] ?? "0")).toBeGreaterThan(2);
});
test("sensor recovery uses the new neutral angle after motion is reenabled", async ({ page }) => {
  await page.goto("/");
  await button(page, "Enable motion").tap();
  await sensor(page, 0, 0);
  await sensor(page, 10, 2);
  await expect(page.locator(".stage")).not.toHaveCSS("rotate", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".hud")).toHaveAttribute("data-reduced", "false");
  await sensor(page, 20, 4);
  await page.waitForTimeout(250);
  await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
  await sensor(page, 30, 4);
  await expect(page.locator(".stage")).not.toHaveCSS("rotate", "none");
});

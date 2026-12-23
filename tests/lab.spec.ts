import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/?lab");
  await expect(page.getByRole("heading")).toHaveText("Navigation lab");
});
test("keyboard, reverse order and odd tail", async ({ page }) => {
  const first = page.getByRole("button", { name: "Sample 1", exact: true });
  await first.focus();
  await page.keyboard.press("End");
  const last = page.getByRole("button", { name: "Sample 27" });
  await expect(last).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("output")).toHaveText("027");
  await page.getByRole("button", { name: "Reverse order" }).click();
  await expect(last).toBeEnabled();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(last).toHaveAttribute("tabindex", "0");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(last).toBeFocused();
});
test("scroll arrows, wheel and drag do not activate buttons", async ({ page }) => {
  await page.getByLabel("Scroll down").click();
  await expect(page.getByText("11% scrolled", { exact: true })).toBeVisible();
  await page.getByLabel("Reduce motion").check();
  await page.locator(".window").hover();
  const rowHeight = await page
    .locator(".window")
    .evaluate((node) => node.getBoundingClientRect().height / 5);
  await page.mouse.wheel(0, rowHeight);
  await expect(page.getByText("22% scrolled", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sample 9", exact: true }).hover();
  await page.mouse.down();
  const box = await page.locator(".window").boundingBox();
  if (!box) throw Error("Missing scroll viewport");
  await page.mouse.move(box.x + 160, box.y + 30, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator("output")).toHaveText("—");
  await expect(page.getByText("22% scrolled", { exact: true })).toHaveCount(0);
});
test("fixture counts and viewport bounds", async ({ page }) => {
  for (const count of [0, 1, 9, 100]) {
    await page.getByRole("combobox").selectOption(String(count));
    await expect(page.locator(".tile")).toHaveCount(Math.min(count, 14));
  }
  for (const [width, height] of [
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3440, 1440],
    [1180, 820],
    [1024, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(
      await page.locator(".tile:enabled").evaluateAll((nodes) =>
        nodes.every((node) => {
          const rect = node.getBoundingClientRect();
          return (
            document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === node
          );
        }),
      ),
    ).toBe(true);
  }
});
test("API never serves the fixture", async ({ request }) => {
  const response = await request.get("/api/settings");
  expect(response.status()).toBe(404);
  expect(await response.text()).not.toMatch(/Navigation lab|src\/main|id="root"/);
});

test.describe("touch input", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  test("touch drag stays captured and a following tap selects", async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    const tile = page.getByRole("button", { name: "Sample 7", exact: true });
    const box = await tile.boundingBox();
    if (!box) throw Error("Missing touch target");
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const dy of [20, 60, 100, 140, 180]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - dy }],
      });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.locator("output")).toHaveText("—");
    await expect(page.getByText("20% scrolled", { exact: true })).toBeVisible();
    await tile.tap();
    await expect(page.locator("output")).toHaveText("007");
  });
});

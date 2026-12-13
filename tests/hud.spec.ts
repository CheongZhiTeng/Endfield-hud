import { expect, type Page, test } from "@playwright/test";
import { fitStage } from "../src/navigation/layout";

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route("https://open.spotify.com/**", (route) => route.fulfill({ body: "Spotify" }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "GitHub Repos" })).toBeVisible();
});

async function hitTargets(page: Page) {
  return page.locator(".surface:enabled").evaluateAll((buttons) =>
    buttons.map((button) => {
      const caption = button.nextElementSibling;
      if (!caption) throw Error("Missing tile contents");
      const { x, y, width, height } = caption.getBoundingClientRect();
      const cx = x + width / 2,
        cy = y + height / 2;
      return {
        id: button.getAttribute("data-id"),
        x: cx,
        y: cy,
        hit: document.elementFromPoint(cx, cy) === button,
      };
    }),
  );
}
test("report anchors, responsive fit and projected hit testing", async ({ page }, testInfo) => {
  const primary = [
    [260, 337],
    [194, 469],
    [165, 610],
    [190, 744],
  ] as const;
  const pairs = [
    [1336, 366],
    [1395, 466],
    [1406, 573],
    [1385, 688],
    [1336, 810],
  ] as const;
  for (const [width, height] of [
    [1536, 960],
    [1920, 1080],
    [2560, 1440],
    [1366, 768],
    [3440, 1440],
    [1180, 820],
    [1024, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const compact = width === 390;
    await expect(page.locator(".surface:enabled")).toHaveCount(compact ? 10 : 14);
    await expect
      .poll(() => page.locator(".hud").evaluate((node) => node.clientHeight))
      .toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // Wait for the React resize commit, not just the CSS viewport update.
    await expect
      .poll(() =>
        page.locator(".scene").evaluate((node) => {
          const box = node.getBoundingClientRect();
          return Math.round(box.left + box.width / 2);
        }),
      )
      .toBe(width / 2);
    await expect
      .poll(() =>
        page.locator(".scene").evaluate((node) => Math.round(node.getBoundingClientRect().width)),
      )
      .toBe(compact ? width : Math.round(1536 * fitStage(width, height).scale));
    const buttons = await hitTargets(page);
    expect(buttons.filter((button) => !button.hit)).toEqual([]);
    if (!compact) {
      const { scale, left, top } = fitStage(width, height);
      const first = await page.locator('[data-id="repos"]').boundingBox();
      if (!first) throw Error("Missing shortcut");
      expect((first.x - left) / scale).toBeCloseTo(126, 0);
      expect((first.y - top) / scale).toBeCloseTo(271, 0);
      expect(first.width / scale).toBeCloseTo(268, 0);
      expect(first.height / scale).toBeCloseTo(130, 0);
      const errors: number[] = [];
      function compare(index: number, expected: readonly [number, number], isPair = false) {
        const a = buttons[index],
          b = buttons[index + Number(isPair)];
        if (!a || !b) throw Error("Missing tile");
        const dx = ((a.x + b.x) / 2 - left) / scale - expected[0];
        const dy = ((a.y + b.y) / 2 - top) / scale - expected[1];
        errors.push(Math.hypot(dx, dy));
      }
      for (const [i, point] of primary.entries()) compare(i, point);
      for (const [i, point] of pairs.entries()) compare(4 + i * 2, point, true);
      expect(Math.max(...errors)).toBeLessThan(15.36);
      console.log(
        width,
        "maximum anchor error in reference pixels",
        Math.max(...errors).toFixed(2),
      );
    }
    if (process.env.HUD_CAPTURE)
      await page.screenshot({ path: testInfo.outputPath(`hud-${width}.png`) });
  }
});
test("selection follows the approved order to the single final tile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  const seen = new Set<string>();
  const down = page.getByRole("button", { name: "Scroll down" });
  for (let step = 0; step <= 9; step++) {
    const visible = await hitTargets(page);
    for (const button of visible.slice(4)) {
      expect(button.hit).toBe(true);
      if (button.id) seen.add(button.id);
    }
    if (step < 9) await down.click();
  }
  expect([...seen].join(",")).toBe(
    "002,003,004,005,008,031,037,038,041,042,044,046,049,050,051,056,059,060,058,072,071,073,074,095,092,093,096",
  );
  await expect(down).toBeDisabled();
  const finalTile = page.getByRole("button", { name: "Passkey directory" });
  await finalTile.click();
  await expect(finalTile).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Home");
  await expect(page.getByRole("button", { name: "Tasks", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(finalTile).toBeFocused();
  await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
});
test("pointer tilt preserves hit targets and the selected edge", async ({ page }) => {
  await page.mouse.move(120, 130);
  await expect(page.locator(".stage")).not.toHaveCSS("rotate", "none");
  const tile = page.getByRole("button", { name: "Spotify" });
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".surface[aria-pressed=true]")).toHaveCount(1);
  await expect(tile).toHaveCSS("background-color", "rgb(255, 244, 136)");
});

test.describe("portrait selection", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
  test("tap targets stay aligned after menu movement", async ({ page }) => {
    await page.getByRole("button", { name: "Scroll down" }).tap();
    const item = page.getByRole("button", { name: "Milestones" });
    await item.tap();
    await expect(item).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "GitHub Repos" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

for (const [width, height] of [
  [1536, 960],
  [390, 844],
] as const) {
  test(`Endmin mask loads on demand at ${width}px and can be closed`, async ({
    page,
  }, testInfo) => {
    const requests: string[] = [];
    await page.route("https://sketchfab.com/**", (route) => {
      requests.push(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<p>Isolated viewer fixture</p>",
      });
    });
    await page.setViewportSize({ width, height });
    const viewer = page.getByRole("region", { name: "Endmin Mask" });
    await expect(viewer.locator("iframe")).toHaveCount(0);
    await expect(viewer.getByRole("link", { name: "VuckyZ" })).toHaveAttribute(
      "href",
      "https://sketchfab.com/VuckyZ123",
    );
    await expect(viewer.getByRole("link", { name: "Sketchfab" })).toHaveAttribute(
      "href",
      "https://sketchfab.com",
    );
    await expect(
      viewer.getByRole("link", { name: "[Arknights: Endfield] Endmin Mask" }),
    ).toHaveAttribute(
      "href",
      "https://sketchfab.com/3d-models/arknights-endfield-endmin-mask-026f836e9cfc458fa7aa98afd27cb976",
    );
    if (process.env.HUD_CAPTURE)
      await page.screenshot({ path: testInfo.outputPath(`mask-${width}.png`) });
    await viewer.getByRole("button", { name: "View 3D model" }).click();
    await expect(viewer.frameLocator("iframe").getByText("Isolated viewer fixture")).toBeVisible();
    if (process.env.HUD_CAPTURE)
      await page.screenshot({ path: testInfo.outputPath(`viewer-${width}.png`) });
    expect(requests).toEqual([
      "https://sketchfab.com/models/026f836e9cfc458fa7aa98afd27cb976/embed?autostart=1&transparent=1",
    ]);
    await viewer.getByRole("button", { name: "Close viewer" }).click();
    await expect(viewer.locator("iframe")).toHaveCount(0);
  });
}

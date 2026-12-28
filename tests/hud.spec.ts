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
  await expect(page.locator(".hud")).toHaveAttribute("data-intro", "false");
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
    [768, 1024],
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    const rotated = width < height;
    await expect(page.locator(".surface:enabled")).toHaveCount(14);
    await expect
      .poll(() => page.locator(".hud").evaluate((node) => node.clientHeight))
      .toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator(".hud")).toHaveAttribute("data-rotated", String(rotated));
    if (rotated) {
      // Adjacent portrait cases have the same data-rotated attribute.
      // Wait for the new scene scale before testing its projected coordinates.
      const { scale, left, top } = fitStage(height, width);
      await expect
        .poll(() =>
          page.locator(".scene").evaluate((el) => Math.round(el.getBoundingClientRect().height)),
        )
        .toBe(Math.round(1536 * scale));
      const buttons = await hitTargets(page);
      expect(buttons.filter((button) => !button.hit)).toEqual([]);
      expect(buttons[0]?.y).toBeLessThan(buttons[4]?.y ?? 0);
      expect(buttons[0]?.x).toBeGreaterThan(buttons[3]?.x ?? 0);
      for (const [index, [x, y]] of pairs.entries()) {
        const a = buttons[4 + index * 2];
        const b = buttons[5 + index * 2];
        if (!a || !b) throw Error("Missing tile");
        const localX = ((a.y + b.y) / 2 - left) / scale;
        const localY = (width - (a.x + b.x) / 2 - top) / scale;
        expect(Math.hypot(localX - x, localY - y)).toBeLessThan(15.36);
      }
      for (const button of await page.locator(".hud button:enabled").all()) {
        const box = await button.boundingBox();
        if (!box) throw Error("Missing HUD control");
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        expect(
          await button.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            return node.contains(
              document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
            );
          }),
        ).toBe(true);
      }
    } else {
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
        .toBe(Math.round(1536 * fitStage(width, height).scale));
      const buttons = await hitTargets(page);
      expect(buttons.filter((button) => !button.hit)).toEqual([]);
      const { scale, left, top } = fitStage(width, height);
      const first = await page.locator('[data-id="hub"]').boundingBox();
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
  await expect(page.getByRole("button", { name: /^Scroll (up|down)$/ })).toHaveCount(0);
  const viewport = page.locator(".viewport");
  await viewport.hover();
  const row = await viewport.evaluate(
    (node) => (108 * node.getBoundingClientRect().height) / node.clientHeight,
  );
  for (let step = 0; step <= 9; step++) {
    const visible = await hitTargets(page);
    for (const button of visible.slice(4)) {
      expect(button.hit).toBe(true);
      if (button.id) seen.add(button.id);
    }
    if (step < 9) {
      await page.mouse.wheel(0, row);
      await expect(page.locator(".secondary button:enabled").first()).not.toHaveAttribute(
        "data-id",
        visible[4]?.id ?? "",
      );
    }
  }
  expect([...seen].join(",")).toBe(
    "002,003,004,005,008,031,037,038,041,042,044,046,049,050,051,056,059,060,058,072,071,073,074,095,092,093,096",
  );
  await expect(viewport).toHaveAttribute("data-fade-bottom", "false");
  const finalTile = page.getByRole("button", { name: "Passkey directory" });
  await finalTile.click();
  await expect(finalTile).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Home");
  await expect(page.getByRole("button", { name: "Tasks", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(finalTile).toBeFocused();
  await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
});
test("the two rim actions follow module order and availability", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const planner = button("Planner");
  const reports = button("Reports");
  await expect(page.locator(".primary .tile-label")).toHaveText([
    "MicroHub",
    "GitHub Repos",
    "YouTube",
    "Spotify",
  ]);
  await reports.click();
  await expect(button("Usage ledger")).toBeFocused();
  await expect(button("Usage ledger")).toHaveAttribute("aria-pressed", "true");
  await planner.click();
  await expect(button("Tasks")).toBeFocused();
  await expect(button("Tasks")).toHaveAttribute("aria-pressed", "true");
  await button("Settings").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Modules/ }).click();
  await button("Move Usage ledger down").click();
  await dialog.getByRole("checkbox", { name: /Tasks/ }).uncheck();
  await button("Apply").click();
  await expect(planner).toBeDisabled();
  await reports.click();
  await expect(button("Usage ledger")).toBeFocused();
  await expect(button("Usage ledger")).toHaveAttribute("aria-pressed", "true");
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
  test("a clockwise swipe scrolls the same list across orientation changes", async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    const tile = page.getByRole("button", { name: "Milestones" });
    const box = await tile.boundingBox();
    if (!box) throw Error("Missing tile");
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const dx of [10, 30, 53]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + dx, y }],
      });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.getByRole("button", { name: "D1 console" })).toBeEnabled();
    await expect(tile).toHaveAttribute("aria-pressed", "false");
    await tile.tap();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator(".hud")).toHaveAttribute("data-rotated", "false");
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "D1 console" })).toBeEnabled();
    expect((await hitTargets(page)).filter((button) => !button.hit)).toEqual([]);
  });
  test("tap targets stay aligned after menu movement", async ({ page }) => {
    await page.getByRole("button", { name: "Reports", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Usage ledger" })).toBeFocused();
    await page.getByRole("button", { name: "Planner", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Tasks", exact: true })).toBeFocused();
    const session = await page.context().newCDPSession(page);
    const viewport = page.locator(".viewport");
    const box = await viewport.boundingBox();
    if (!box) throw Error("Missing module menu");
    const y = box.y + box.height / 2;
    for (let swipe = 0; swipe < 3; swipe++) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: box.x + 20, y }],
      });
      for (const fraction of [0.15, 0.35, 0.55, 0.8]) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: box.x + box.width * fraction, y }],
        });
      }
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await expect(viewport).toHaveAttribute("data-fade-bottom", "false");
    const item = page.getByRole("button", { name: "Passkey directory" });
    await item.tap();
    await expect(item).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "GitHub Repos" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

test("the player sits above a non-interactive instrument at desktop and portrait sizes", async ({
  page,
}) => {
  for (const [width, height] of [
    [1536, 960],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".dial-face")).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose audio" })).toBeVisible();
    await expect(page.locator(".console .album img")).toHaveJSProperty("complete", true);
    await expect(page.locator(".instrument")).toHaveText("");
    await expect(page.locator(".instrument").locator("button, a, iframe, img, canvas")).toHaveCount(
      0,
    );
    await expect(page.locator(".instrument")).toHaveCSS("pointer-events", "none");
  }
});
test("module cards translate along the curve without shearing during a scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1536, height: 960 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tile = page.getByRole("button", { name: "Focus timer" });
  const measure = () =>
    tile.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const transform = new DOMMatrix(getComputedStyle(node).transform);
      return {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        skewX: transform.c,
        skewY: transform.b,
      };
    });
  const start = await measure();
  await page.locator(".viewport").hover();
  await page.mouse.wheel(0, 54);
  await expect.poll(async () => (await measure()).y).toBeLessThan(start.y - 40);
  const middle = await measure();
  expect(middle.x).toBeLessThan(start.x);
  expect(middle.y).toBeGreaterThan(start.y - 70);
  expect(middle).toMatchObject({ width: start.width, height: start.height, skewX: 0, skewY: 0 });
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
});

test.describe("fast module swipes", () => {
  test.use({ hasTouch: true, reducedMotion: "no-preference" });
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [1536, 960],
  ] as const) {
    test(`a large move keeps visible rows and active controls in sync at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await expect(page.locator(".hud")).toHaveAttribute("data-intro", "false");
      const menu = page.locator(".viewport");
      const box = await menu.boundingBox();
      if (!box) throw Error("Missing menu");
      // Inspect the DOM in the input task, before an asynchronous render can
      // fill a gap that would flash for one frame.
      await menu.evaluate((node) => {
        const record = () => {
          const visible = Array.from(
            node.querySelectorAll(".menu-row:has(button:enabled)"),
            (row) => row.getAttribute("data-row"),
          );
          const tabs = node.querySelectorAll('button:enabled[tabindex="0"]').length;
          node.setAttribute("data-swipe-result", `${visible.join(",")}/${tabs}`);
        };
        document.addEventListener("pointermove", record);
        document.addEventListener(
          "pointerup",
          () => document.removeEventListener("pointermove", record),
          { once: true },
        );
      });
      const c = await page.context().newCDPSession(page);
      const point = (f: number) => ({
        x: box.x + box.width * (width < height ? f : 0.55),
        y: box.y + box.height * (width < height ? 0.55 : 1 - f),
      });
      await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(0.08)] });
      await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(0.87)] });
      await expect(menu).toHaveAttribute("data-swipe-result", "4,5,6,7,8/1");
      await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(0.12)] });
      await expect(menu).toHaveAttribute("data-swipe-result", "0,1,2,3,4/1");
      await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    });
  }
});

test("desktop wheel preserves hit targets and the single menu tab stop after reversing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1536, height: 960 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".hud")).toHaveAttribute("data-intro", "false");
  const menu = page.locator(".viewport");
  await menu.hover();
  const tabStop = menu.locator('button:enabled[tabindex="0"]');
  await page.mouse.wheel(0, 1450);
  await expect(menu).toHaveAttribute("data-fade-bottom", "false");
  await expect(tabStop).toHaveCount(1);
  await menu.locator('[data-id="096"]').click();
  await expect(menu.locator('[data-id="096"]')).toHaveAttribute("aria-pressed", "true");
  await menu.hover();
  await page.mouse.wheel(0, -1450);
  await expect(menu).toHaveAttribute("data-fade-top", "false");
  await expect(tabStop).toHaveAttribute("data-id", "002");
  await tabStop.click();
  await expect(menu.locator('[data-id="002"]')).toHaveAttribute("aria-pressed", "true");
});

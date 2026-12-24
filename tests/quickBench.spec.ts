import { expect, test } from "@playwright/test";

test("benchmark is opt-in, cancels cleanly and never saves a profile", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".stage")).toBeVisible();
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType("resource").some((r) => r.name.includes("QuickBench")),
    ),
  ).toBe(false);
  await page.goto("/?benchmark=1");
  await page.getByText("开始测试").click();
  await expect(page.frameLocator("iframe").locator('.hud[data-low="false"]')).toBeVisible({
    timeout: 15000,
  });
  await page.getByText("停止").click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("已停止测试");
  await expect(page.getByText("下载 JSON")).toHaveCount(0);
  await page.getByText("开始测试").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("status")).toContainText("视口");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("hud-storage-notice"))).toBeNull();
});
test("camera keeps its local roll and the CSS reflection resumes at the current pose", async ({
  page,
}) => {
  await page.goto("/?renderer=webgl2");
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))));
  const canvas = page.locator('.dial-face[data-renderer="webgl2"] canvas');
  await expect(canvas).toBeVisible({ timeout: 15000 });
  const glint = page.locator(".glint");
  await page.mouse.move(1100, 600);
  const stage = page.locator(".stage");
  await expect(stage).not.toHaveCSS("rotate", "none");
  await page.waitForTimeout(800);
  const error = await stage.evaluate((el) => {
    const x = (2 * 1100) / innerWidth - 1,
      y = (2 * 600) / innerHeight - 1;
    const expected = new DOMMatrix()
      .rotateAxisAngle(0, 1, 0, x * 7)
      .rotateAxisAngle(1, 0, 0, -y * 5)
      .rotateAxisAngle(0, 0, 1, x * 1.2);
    const [a, b, c, angle] = getComputedStyle(el).rotate.split(" ").map(parseFloat);
    const matrix = new DOMMatrix().rotateAxisAngle(a, b, c, angle);
    const values = expected.toFloat64Array();
    return Math.max(...matrix.toFloat64Array().map((n, i) => Math.abs(n - (values[i] ?? 0))));
  });
  expect(error).toBeLessThan(0.0001);
  await expect(glint).toHaveCSS("translate", "none");
  const lost = await canvas.evaluate((el) => {
    const ext = (el as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return !!ext;
  });
  if (lost) {
    await expect(glint).toBeVisible();
    await expect(glint).not.toHaveCSS("translate", "none");
  }
});

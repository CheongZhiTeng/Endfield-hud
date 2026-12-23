import { expect, test } from "@playwright/test";

test("independent browser profiles keep records and onboarding local", async ({
  browser,
  baseURL,
}) => {
  const first = await browser.newPage({ baseURL, reducedMotion: "reduce" });
  const other = await browser.newPage({ baseURL, reducedMotion: "reduce" });
  const external: string[] = [];
  for (const p of [first, other]) {
    p.on("request", (r) => {
      if (r.url().startsWith("http") && !r.url().startsWith(String(baseURL)))
        external.push(r.url());
    });
  }
  await first.goto("/");
  await first.getByRole("button", { name: "Got it" }).click();
  await first.locator('[data-id="003"]').click();
  await first.locator(".workspace .bar .action").click();
  await first.locator("#field-title").fill("Only first profile");
  await first.getByRole("button", { name: "Save", exact: true }).click();
  await expect(first.locator(".row-title")).toHaveText("Only first profile");
  await first.reload();
  await expect(first.locator(".profile")).toContainText("Operator");
  await expect(first.locator(".storage-notice")).toHaveCount(0);
  await other.goto("/");
  await expect(other.locator(".storage-notice")).toBeVisible();
  await other.locator('[data-id="003"]').click();
  await expect(other.locator(".workspace .bar .action")).toBeVisible();
  await expect(other.locator(".row-title")).toHaveCount(0);
  expect(external).toEqual([]);
  await first.close();
  await other.close();
});
for (const [locale, expected] of [
  ["en-US", "en-GB"],
  ["zh-CN", "zh-CN"],
  ["zh-HK", "zh-TW"],
  ["ja-JP", "ja"],
] as const) {
  test.describe(locale, () => {
    test.use({ locale, reducedMotion: "reduce" });
    test("system language and first visit controls fit the dial", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", expected);
      for (const [width, height] of [
        [1920, 1080],
        [390, 844],
        [320, 640],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect(page.locator(".notice-button")).toBeVisible();
        await expect
          .poll(() =>
            page.locator(".notice-button").evaluate((el) => {
              const rect = el.getBoundingClientRect();
              return (
                document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) ===
                  el && document.documentElement.scrollWidth <= innerWidth
              );
            }),
          )
          .toBe(true);
      }
      await page.locator(".notice-button").click();
      await page.locator('[data-id="repos"]').click();
      await expect(page.locator("#repo-user")).toBeVisible();
      await page.locator("#repo-user").fill("not/a-name");
      expect(
        await page.locator("#repo-user").evaluate((el) => (el as HTMLInputElement).validity.valid),
      ).toBe(false);
    });
  });
}

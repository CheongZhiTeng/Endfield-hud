import { expect, type Page, test } from "@playwright/test";

test.beforeEach(async ({ page, context }) => {
  await context.route(/^https:\/\//, (route) =>
    route.fulfill({ contentType: "text/html", body: "Isolated destination" }),
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
});

async function checkPopup(page: Page, label: string, expected: string) {
  const opened = page.waitForEvent("popup");
  await page.getByRole("button", { name: label, exact: true }).click();
  const tab = await opened;
  await tab.waitForLoadState();
  expect(tab.url()).toBe(expected);
  await expect(tab.locator("body")).toHaveText("Isolated destination");
  expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, ""]);
  await tab.close();
}
test("all five public links open isolated tabs", async ({ page }) => {
  await page.getByRole("button", { name: "GitHub Repos" }).click();
  await page.getByLabel("GitHub username").fill("example");
  await checkPopup(page, "Open repositories", "https://github.com/example?tab=repositories");
  await expect(page.locator(".repo-setup")).toHaveCount(0);
  await page.reload();
  await checkPopup(page, "GitHub Repos", "https://github.com/example?tab=repositories");
  await checkPopup(page, "Gmail", "https://mail.google.com/");
  await checkPopup(page, "YouTube", "https://www.youtube.com/");
  await checkPopup(page, "Spotify", "https://open.spotify.com/");
  await checkPopup(page, "MicroHub", "https://fysamcs.github.io/");
});
test("settings validate before applying edits and return focus on dismissal", async ({
  page,
}, info) => {
  const trigger = page.getByRole("button", { name: "Settings" });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (process.env.HUD_CAPTURE) await page.screenshot({ path: info.outputPath("settings.png") });
  await dialog.getByLabel("Display name").fill("Updated");
  const url = dialog.getByLabel("MicroHub");
  const apply = dialog.getByRole("button", { name: "Apply" });
  await url.fill("javascript:alert(1)");
  await apply.click();
  await expect(dialog.getByRole("alert")).toContainText("MicroHub");
  await expect(page.locator(".profile")).toContainText("Operator");
  await url.fill("https://fysamcs.github.io/tools");
  await dialog.getByLabel("Reduce motion").check();
  await apply.click();
  await expect(page.locator(".profile")).toContainText("Updated");
  await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
  await expect(trigger).toBeFocused();
  await checkPopup(page, "MicroHub", "https://fysamcs.github.io/tools");
  await trigger.click();
  await dialog.getByLabel("Display name").fill("Discard");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".profile")).toContainText("Updated");
});
test("portrait module controls reorder and hide items", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Modules/ }).click();
  if (process.env.HUD_CAPTURE) await page.screenshot({ path: info.outputPath("modules.png") });
  await dialog.getByRole("button", { name: "Move Quick notes up" }).click();
  await expect(dialog.getByRole("button", { name: "Move Quick notes down" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Move Quick notes down" })).toBeFocused();
  await dialog.getByRole("button", { name: "Move Quick notes up" }).click();
  await dialog.getByRole("checkbox", { name: /Focus timer/ }).uncheck();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(page.locator(".secondary button").first()).toHaveAccessibleName("Quick notes");
  await expect(page.locator(".secondary button").nth(1)).toHaveAccessibleName("Tasks");
  await expect(page.locator(".secondary button").nth(2)).toHaveAccessibleName("Bookmarks");
});
test("profile rejects non-raster files and crops a local PNG", async ({ page }) => {
  await page.getByRole("button", { name: "Settings" }).click();
  const picker = page.getByLabel("Choose avatar");
  await picker.setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(page.getByRole("alert")).toContainText("Image rejected");
  const buffer = await page.locator(".identity .portrait").screenshot();
  await picker.setInputFiles({ name: "ok.png", mimeType: "image/png", buffer });
  await expect(page.getByRole("button", { name: "Remove image" })).toBeVisible();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.locator(".profile img")).toHaveJSProperty("naturalWidth", 160);
});
test.describe("local timezone", () => {
  test.use({ timezoneId: "Asia/Kuala_Lumpur" });
  test("Kuala Lumpur clock rolls into the next year", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-31T15:59:50Z") });
    await page.reload();
    await expect(page.locator("time strong")).toHaveText("23:59");
    await page.clock.fastForward(12000);
    await expect(page.locator("time strong")).toHaveText("00:00");
    await expect(page.locator("time span")).toHaveText("Fri, 01 Jan 2027");
  });
});

import { expect, type Page, test } from "@playwright/test";

const click = (p: Page, name: string) => p.getByRole("button", { name, exact: true }).click();
test.use({ reducedMotion: "reduce" });
test("profile, language, clock, custom labels and filtered order persist across reload", async ({
  page,
}) => {
  await page.goto("/");
  await click(page, "Settings");
  await page.getByLabel("Display name").fill("Orbit");
  await page.getByLabel("Signature").fill("North");
  await page.getByLabel("Profile · hub").fill("My link");
  await click(page, "Modules");
  await page.getByLabel("Search modules").fill("002");
  await page.getByRole("checkbox", { name: /Tasks/ }).uncheck();
  await click(page, "Time");
  await page.getByLabel("Time zone").selectOption("UTC");
  await page.getByLabel("Show seconds").uncheck();
  await page.getByLabel("12-hour clock").check();
  await page.getByLabel("Language").selectOption("zh-CN");
  await click(page, "应用");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".profile")).toContainText("OrbitNorth");
  await expect(page.locator("time em")).toHaveText(/^(am|pm)$/i);
  await expect(page.locator(".primary button").first()).toHaveAccessibleName("My link");
  await expect(page.locator(".secondary button").first()).toHaveAccessibleName("速记");
  await click(page, "设置");
  await click(page, "数据");
  page.once("dialog", (d) => d.accept());
  await click(page, "重置全部设置");
  await click(page, "Cancel");
  await expect(page.locator(".secondary button").first()).toHaveAccessibleName("速记");
});
test("drag to reorder previews, cancels and persists", async ({ page }) => {
  await page.goto("/");
  for (const end of ["Cancel", "Apply"]) {
    await click(page, "Settings");
    await click(page, "Modules");
    const first = page.locator(".grip").first(),
      third = page.locator(".grip").nth(2);
    const from = await first.boundingBox(),
      to = await third.boundingBox();
    if (!from || !to) throw Error();
    await page.mouse.move(from.x + 8, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(to.x + 8, to.y + 18, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator(".secondary button").nth(2)).toHaveAccessibleName("Tasks");
    await click(page, end);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.reload();
    await expect(
      page.locator(".secondary button").nth(end === "Apply" ? 2 : 0),
    ).toHaveAccessibleName("Tasks");
  }
});
test("storage unavailable leaves HUD usable, save fails visibly", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw Error("blocked");
      },
    }),
  );
  await page.goto("/");
  await click(page, "Settings");
  await page.getByLabel("Display name").fill("Lost");
  await click(page, "Apply");
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await click(page, "Cancel");
  await expect(page.locator(".profile")).not.toContainText("Lost");
});
test("JSON import stays in preview until explicitly applied", async ({ page }) => {
  await page.goto("/");
  await click(page, "Settings");
  await click(page, "Data");
  const result = page.waitForEvent("download");
  await click(page, "Export JSON");
  const file = await (await result).path();
  await click(page, "Profile");
  await page.getByLabel("Display name").fill("New");
  await click(page, "Data");
  const input = page.getByLabel("Import JSON");
  await input.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.getByRole("alert")).toContainText("Invalid backup");
  await input.setInputFiles(file);
  await expect(page.locator(".diff")).toContainText("Operator");
  await click(page, "Use preview");
  await click(page, "Profile");
  await expect(page.getByLabel("Display name")).toHaveValue("Operator");
});
test("legacy appearance survives migration and corrupt profile falls back independently", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".hud")).toBeVisible();
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("endfield-appearance");
      req.onsuccess = () => {
        const db = req.result,
          tx = db.transaction("preferences", "readwrite");
        tx.objectStore("preferences").put({ brightness: 71, ambient: false }, "display");
        tx.objectStore("preferences").put({ modules: [] }, "profile");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  });
  await page.reload();
  await expect(page.locator(".wallpaper")).toHaveCSS("opacity", "0.71");
  await expect(page.locator(".hud")).toHaveAttribute("data-ambient", "false");
  await click(page, "Settings");
  await page.getByLabel("Display name").fill("Recovered");
  await click(page, "Apply");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".profile")).toContainText("Recovered");
  await expect(page.locator(".wallpaper")).toHaveCSS("opacity", "0.71");
});
test.describe("touch editing", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a drag across the rotated module list moves a row", async ({ page }) => {
    await page.goto("/");
    await click(page, "Settings");
    await click(page, "Modules");
    const session = await page.context().newCDPSession(page);
    await page.locator(".settings-body").evaluate(async (body) => {
      await Promise.all(body.getAnimations().map((animation) => animation.finished));
      body.querySelector(".order li")?.scrollIntoView({ block: "start", inline: "nearest" });
    });
    const grips = page.locator(".grip");
    const first = await grips.nth(0).boundingBox();
    const second = await grips.nth(1).boundingBox();
    if (!first || !second) throw Error("Missing reorder handles");
    const x = first.x + first.width / 2;
    const y = first.y + first.height / 2;
    const distance = second.x + second.width / 2 - x;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const fraction of [0.25, 0.5, 0.75, 1])
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + fraction * distance, y }],
      });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.locator(".secondary button").first()).toHaveAccessibleName("Quick notes");
  });
});

test("a rejected storage transaction leaves the previous profile intact", async ({ page }) => {
  await page.goto("/");
  await click(page, "Settings");
  await page.getByLabel("Display name").fill("Kept");
  await click(page, "Apply");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const req = put.call(this, value, key);
      if (key === "version") this.transaction.abort();
      return req;
    };
  });
  await click(page, "Settings");
  await page.getByLabel("Display name").fill("Failed");
  await click(page, "Apply");
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await page.reload();
  await expect(page.locator(".profile")).toContainText("Kept");
});

import { expect, type Page, test } from "@playwright/test";
import { moduleRegistry } from "../src/hud/registry";
import { columns, type Field, type RecordId, services } from "../src/modules/model";

const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
test.use({ reducedMotion: "reduce" });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(btn(page, "Planner")).toBeVisible();
});
async function open(page: Page, id: string) {
  const tile = page.locator(`.secondary [data-id="${id}"]:enabled`);
  if (!(await tile.count())) {
    await page.locator(".secondary button:enabled").first().focus();
    await page.keyboard.press("Home");
    const index = moduleRegistry.findIndex((m) => m.id === id);
    for (let i = 0; i < Math.floor(index / 2); i++) await page.keyboard.press("ArrowDown");
  }
  await tile.click();
  await expect(page.locator("#tool-heading")).toHaveText(
    moduleRegistry.find((m) => m.id === id)?.label ?? "unknown",
  );
}
const values: Partial<Record<Field, string>> = {
  due: "2027-06-01",
  note: "local text",
  url: "https://example.org/",
  group: "Study",
  target: "example.org",
  used: "85",
  cap: "100",
  unit: "GB",
  device: "Laptop",
  resolution: "1920×1080",
  fps: "60",
  quality: "High",
};
async function create(page: Page, id: RecordId) {
  await open(page, id);
  await page.locator(".workspace .bar .action").click();
  await expect(page.locator(".workspace:modal")).toBeVisible();
  await page.locator("#field-title").fill(`Entry ${id}`);
  for (const field of columns[id]) {
    const value = values[field];
    if (value) await page.locator(`#field-${field}`).fill(value);
  }
  await btn(page, "Save").click();
  await expect(page.locator(".row-title").first()).toHaveText(`Entry ${id}`);
}
for (const group of [
  ["002", "003", "005", "008"],
  ["042", "046", "049", "050"],
  ["072", "073", "074", "096"],
] as const) {
  test(`save, use and reopen records ${group.join(" ")}`, async ({ page }) => {
    test.setTimeout(70000);
    for (const id of group) {
      await create(page, id);
      if (id === "002" || id === "049" || id === "003" || id === "096") {
        const check = page.locator("article button[aria-pressed]");
        await check.click();
        await expect(check).toHaveAttribute("aria-pressed", "true");
      }
      if (id === "008") {
        await page.locator(".habit button").first().click();
        await expect(page.locator("summary")).toContainText("Streak · 1");
      }
      if (id === "050") await expect(page.locator(".meta")).toContainText("85%");
      await page.keyboard.press("Escape");
      await expect(btn(page, "Expand")).toBeVisible();
    }
    await page.reload();
    for (const id of group) {
      await open(page, id);
      await expect(page.locator(".row-title")).toHaveText(`Entry ${id}`);
    }
  });
}
test("all 12 external entries open isolated tabs, using local configuration where needed", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await context.route(/^https:\/\//, (route) =>
    route.fulfill({ contentType: "text/html", body: "Target" }),
  );
  for (const [id, link] of Object.entries(services)) {
    let expected = link;
    if (!link) {
      await open(page, id);
      if (id === "037" || id === "038") {
        await page.getByLabel("Repository").fill("org/project");
        if (id === "037") await page.getByLabel("Branch").fill("feature/demo");
        expected = `https://github.com/org/project/${id === "037" ? "commits/feature/demo/" : "milestones"}`;
      } else {
        expected = `https://dash.cloudflare.com/example/${id}`;
        await page.getByLabel("HTTPS link").fill(expected);
      }
      await btn(page, "Save link").click();
      await expect(page.locator(".service [role=status]")).toHaveText("Saved");
    }
    const popup = page.waitForEvent("popup");
    await open(page, id);
    const tab = await popup;
    await tab.waitForLoadState();
    expect(tab.url()).toBe(expected);
    expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([
      true,
      "",
    ]);
    await tab.close();
  }
});
test("timer survives switching tools and corrects for time in background", async ({ page }) => {
  await page.clock.install();
  await open(page, "004");
  await page.getByLabel("Minutes").fill("1");
  await btn(page, "Start").click();
  await open(page, "002");
  await page.clock.fastForward(62000);
  await open(page, "004");
  await expect(page.locator(".timer strong")).toHaveText("00:00");
  await expect(page.locator(".timer")).toContainText("Time is up");
});
test("calculator and QR stay local", async ({ page }) => {
  await open(page, "092");
  const input = page.getByLabel("Expression");
  await input.fill("(2+3)*10%");
  await input.press("Enter");
  await expect(input).toHaveValue("0.5");
  await open(page, "093");
  await page.getByLabel("Public HTTPS link").fill("https://localhost/");
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByLabel("Public HTTPS link").fill("https://example.org/docs");
  const file = page.waitForEvent("download");
  await btn(page, "Download PNG").click();
  expect((await file).suggestedFilename()).toBe("link.png");
});
test("backup preview, reject invalid data, restore deleted records", async ({ page }) => {
  await create(page, "002");
  await btn(page, "Collapse").click();
  await btn(page, "Settings").click();
  await btn(page, "Data").click();
  const file = page.waitForEvent("download");
  await btn(page, "Export records").click();
  const path = await (await file).path();
  await btn(page, "Cancel").click();
  page.on("dialog", (d) => d.accept());
  await btn(page, "Delete").click();
  await expect(page.locator(".row-title")).toHaveCount(0);
  await btn(page, "Settings").click();
  await btn(page, "Data").click();
  const picker = page.getByLabel("Import records");
  await picker.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.locator(".module-data > [role=status]")).toHaveText("Invalid backup");
  await picker.setInputFiles(path);
  await expect(page.locator(".module-data")).toContainText("Tasks · 0 → 1");
  await btn(page, "Replace all records").click();
  await expect(page.locator(".module-data > [role=status]")).toHaveText("Saved");
  await btn(page, "Cancel").click();
  await expect(page.locator(".row-title")).toHaveText("Entry 002");
});
test("portrait expanded workspace can edit and restore a note without using Save", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "003");
  await page.locator(".bar .action").click();
  await page.locator("#field-title").fill("Offline");
  await page.locator("#field-note").fill("Leave without saving");
  await expect(page.locator(".editor .hint")).toContainText("Saved");
  const box = await page.locator(".workspace").boundingBox();
  expect(
    box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844,
  ).toBeTruthy();
  await page.reload();
  await open(page, "003");
  await page.getByLabel("Search", { exact: true }).fill("without");
  await expect(page.locator(".row-title")).toHaveText("Offline");
});
test("module write failure keeps the draft open", async ({ page }) => {
  await page.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, version) => {
      if (name === "endfield-tools") throw Error("no storage");
      return open(name, version);
    };
  });
  await open(page, "002");
  await page.locator(".bar .action").click();
  await page.locator("#field-title").fill("Retry");
  await btn(page, "Save").click();
  await expect(page.getByRole("alert")).toHaveText("Storage unavailable");
  await expect(page.locator("#field-title")).toHaveValue("Retry");
});

test("separate tabs preserve the latest text on pin, flag stale edits and save copies", async ({
  page,
  context,
}) => {
  await create(page, "003");
  const other = await context.newPage();
  // Freeze one tab's cache to exercise transaction checks without notifications.
  await other.addInitScript(() =>
    Object.defineProperty(window, "BroadcastChannel", { value: undefined }),
  );
  await other.goto("/");
  await open(other, "003");
  await expect(other.locator(".snippet")).toHaveText("local text");
  await page.locator(".row-title").click();
  await page.locator("#field-note").fill("first revision");
  await btn(page, "Back").click();
  await btn(other, "Pin").click();
  await expect(other.locator(".snippet")).toHaveText("first revision");
  await other.locator(".row-title").click();
  await other.locator("#field-note").fill("second revision");
  await btn(other, "Back").click();
  await page.locator(".row-title").click();
  await page.locator("#field-note").fill("private draft");
  await expect(page.locator(".editor [role=alert]")).toHaveText("Changed elsewhere");
  await btn(page, "Save copy").click();
  await expect(page.locator(".snippet")).toHaveText(["second revision", "private draft"]);
  await other.close();
});
test("a blank title never reports Saved, and typing is batched before switching tools", async ({
  page,
}) => {
  await create(page, "003");
  await page.locator(".workspace .bar .action").click();
  const note = page.locator("#field-note");
  await note.fill("untitled");
  await expect(page.locator(".editor .hint")).toContainText("Unsaved");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "rows" && value.id === "003")
        sessionStorage.setItem("writes", String(Number(sessionStorage.getItem("writes")) + 1));
      return put.call(this, value, key);
    };
  });
  await page.locator("#field-title").fill("Draft");
  await note.pressSequentially(" content");
  await expect(page.locator(".editor .hint")).toContainText("Saved");
  expect(await page.evaluate(() => sessionStorage.getItem("writes"))).toEqual("1");
  await btn(page, "Collapse").click();
  await note.fill("latest text");
  await open(page, "002");
  await open(page, "003");
  await expect(page.locator(".snippet").first()).toHaveText("latest text");
});
test("consecutive habit clicks merge and a deleted record cannot reappear", async ({
  page,
  context,
}) => {
  await create(page, "008");
  await page.locator(".habit summary").click();
  await page.getByLabel("Month", { exact: true }).fill("2024-02");
  const dates = page.locator(".calendar button");
  await dates.evaluateAll((buttons) => {
    for (const button of buttons.slice(0, 2)) (button as HTMLButtonElement).click();
  });
  await expect(page.locator('.calendar [aria-pressed="true"]')).toHaveCount(2);
  const other = await context.newPage();
  await other.goto("/");
  await open(other, "008");
  await other.locator(".row-title").click();
  page.once("dialog", (d) => d.accept());
  await btn(page, "Delete").click();
  await expect(page.locator(".row-title")).toHaveCount(0);
  await other.locator("#field-title").fill("Changed");
  await btn(other, "Save").click();
  await expect(other.getByRole("alert")).toHaveText("Changed elsewhere");
  await btn(other, "Reload").click();
  await expect(other.locator(".row-title")).toHaveCount(0);
});
test("export reads committed data across tabs and blocks on read failure", async ({
  page,
  context,
}) => {
  await btn(page, "Settings").click();
  await btn(page, "Data").click();
  const other = await context.newPage();
  await other.addInitScript(() =>
    Object.defineProperty(window, "BroadcastChannel", { value: undefined }),
  );
  await other.goto("/");
  await create(other, "002");
  await expect(page.locator(".module-data")).toContainText("Module records / 0");
  const download = page.waitForEvent("download");
  await btn(page, "Export records").click();
  const { readFile } = await import("node:fs/promises");
  const parsed = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(parsed.lists["002"][0].values.title).toBe("Entry 002");
  expect(parsed.links).toEqual({});
  await page.evaluate(() => {
    indexedDB.open = () => {
      throw Error("blocked");
    };
  });
  let downloads = 0;
  page.on("download", () => downloads++);
  await btn(page, "Export records").click();
  await expect(page.locator(".module-data > [role=status]")).toHaveText("Storage unavailable");
  expect(downloads).toBe(0);
});
test("service edits follow saved links while protecting a conflicting draft", async ({ page }) => {
  await open(page, "037");
  const input = page.locator('.workspace input[type="url"]');
  async function change(url: string) {
    await btn(page, "Settings").click();
    await btn(page, "Data").click();
    await page.getByLabel("External services", { exact: true }).selectOption("037");
    await page.locator('.settings .service input[type="url"]').fill(url);
    await btn(page, "Save link").click();
    await expect(page.locator(".settings .service [role=status]")).toHaveText("Saved");
    await btn(page, "Cancel").click();
  }
  await change("https://github.com/org/project");
  await expect(input).toHaveValue("https://github.com/org/project");
  await input.fill("https://github.com/org/draft");
  await change("https://github.com/org/latest");
  await expect(input).toHaveValue("https://github.com/org/draft");
  await expect(btn(page, "Save link")).toBeDisabled();
  await btn(page, "Reload").click();
  await expect(input).toHaveValue("https://github.com/org/latest");
});

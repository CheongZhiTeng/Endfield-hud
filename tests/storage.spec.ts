import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });
for (const valid of [true, false]) {
  test(
    valid
      ? "v1 records migrate atomically and 5000 notes paginate"
      : "invalid legacy data rolls back without deleting the old store",
    async ({ page }) => {
      await page.route("**/seed.html", (route) =>
        route.fulfill({ contentType: "text/html", body: "" }),
      );
      await page.goto("/seed.html");
      await page.evaluate(
        (valid) =>
          new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("endfield-tools", 1);
            request.onupgradeneeded = () => {
              const rows = Array.from({ length: valid ? 5000 : 1 }, (_, i) => ({
                key: String(i),
                updated: i,
                values: { title: valid ? `Entry ${i}` : "", note: "plain text" },
                days: [],
                done: false,
              }));
              request.result.createObjectStore("data").put(
                {
                  version: 1,
                  lists: { "003": rows },
                  links: { "037": "https://github.com/example/demo" },
                },
                "modules",
              );
            };
            request.onsuccess = () => {
              request.result.close();
              resolve();
            };
            request.onerror = () => reject(request.error);
          }),
        valid,
      );
      await page.goto("/");
      await page.getByRole("button", { name: "Quick notes", exact: true }).click();
      if (valid) {
        await expect(page.locator(".row-title")).toHaveCount(30);
        await expect(page.locator(".row-title").first()).toHaveText("Entry 4999");
        await page.getByRole("button", { name: "Next page" }).click();
        await expect(page.locator(".row-title").first()).toHaveText("Entry 4969");
        await page.getByRole("searchbox").fill("Entry 1234");
        await expect(page.locator(".row-title")).toHaveText("Entry 1234");
      } else {
        await expect(page.locator(".workspace footer")).toContainText("Storage unavailable");
      }
      const result = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open("endfield-tools");
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction("data", "readonly");
              const store = tx.objectStore("data");
              const old = store.get("modules"),
                links = store.get("links");
              tx.oncomplete = () => {
                db.close();
                resolve([db.version, !!old.result, links.result?.["037"] ?? null]);
              };
            };
            request.onerror = () => reject(request.error);
          }),
      );
      expect(result).toEqual(
        valid ? [3, false, "https://github.com/example/demo"] : [1, true, null],
      );
    },
  );
}
for (const valid of [true, false]) {
  test(
    valid
      ? "v2 upgrade preserves notes, link settings and exact UTF-8 quota"
      : "corrupt v2 upgrade preserves original data",
    async ({ page }) => {
      await page.route("**/seed.html", (route) =>
        route.fulfill({ contentType: "text/html", body: "seed" }),
      );
      await page.goto("/seed.html");
      await page.evaluate(
        (valid) =>
          new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("endfield-tools", 2);
            request.onupgradeneeded = () => {
              const store = request.result.createObjectStore("data");
              store.put(
                [
                  {
                    key: "test",
                    updated: 42,
                    values: { title: valid ? "旧笔记" : "", note: "旧正文" },
                    done: false,
                    days: [],
                  },
                ],
                "003",
              );
              store.put({ "037": "https://github.com/example/project" }, "links");
            };
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              request.result.close();
              resolve();
            };
          }),
        valid,
      );
      await page.goto("/");
      await page.locator('[data-id="003"]').click();
      if (valid) {
        await expect(page.locator(".snippet")).toHaveText("旧正文");
        await page.locator(".row-title").click();
        await page.locator("#field-note").fill("新版 🔧");
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(page.locator(".snippet")).toHaveText("新版 🔧");
      } else await expect(page.locator(".workspace footer")).toContainText("Storage unavailable");
      const result = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open("endfield-tools");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction([...db.objectStoreNames]);
              const data = tx.objectStore("data");
              const old = data.get("003"),
                stats = data.get("stats"),
                links = data.get("links");
              const row =
                db.version === 3 ? tx.objectStore("rows").get(["003", "test"]) : undefined;
              tx.oncomplete = () => {
                const expected = new TextEncoder().encode(
                  JSON.stringify({
                    version: 1,
                    lists: { "003": [row?.result.row] },
                    links: links.result,
                  }),
                ).length;
                resolve([
                  db.version,
                  old.result?.[0].values.note ?? null,
                  links.result["037"],
                  stats.result?.size === expected,
                ]);
                db.close();
              };
            };
          }),
      );
      expect(result).toEqual([
        valid ? 3 : 2,
        valid ? null : "旧正文",
        "https://github.com/example/project",
        valid,
      ]);
    },
  );
}

test("migration rolls back if v2 metadata references a missing list", async ({ page }) => {
  await page.route("**/seed.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "seed" }),
  );
  await page.goto("/seed.html");
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("endfield-tools", 2);
        open.onupgradeneeded = () =>
          open.result.createObjectStore("data").put({ "003": 4096 }, "sizes");
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
        open.onerror = () => reject(open.error);
      }),
  );
  await page.goto("/");
  await page.locator('[data-id="003"]').click();
  await expect(page.locator(".workspace footer")).toContainText("Storage unavailable");
  expect(
    await page.evaluate(
      async () => (await indexedDB.databases()).find((db) => db.name === "endfield-tools")?.version,
    ),
  ).toBe(2);
});

test("delayed worker results cannot leave the previous note actionable", async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.Worker;
    window.Worker = class extends Original {
      override postMessage(message: unknown) {
        const query = message as { needle?: string };
        if (query.needle === "entry 88") setTimeout(() => super.postMessage(message), 700);
        else super.postMessage(message);
      }
    };
  });
  await page.route("**/seed.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "seed" }),
  );
  await page.goto("/seed.html");
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("endfield-tools", 2);
        open.onupgradeneeded = () =>
          open.result.createObjectStore("data").put(
            Array.from({ length: 100 }, (_, i) => ({
              key: String(i),
              updated: i,
              values: { title: `Entry ${i}`, note: "text" },
              done: false,
              days: [],
            })),
            "003",
          );
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
        open.onerror = () => reject(open.error);
      }),
  );
  await page.goto("/");
  await page.locator('[data-id="003"]').click();
  const field = page.getByRole("searchbox");
  await expect(page.locator(".row-title")).toHaveCount(30);
  await field.fill("Entry 77");
  await expect(page.locator(".row-title")).toHaveText("Entry 77");
  await field.fill("Entry 88");
  await expect(page.locator(".empty-tool")).toHaveText("Loading");
  await expect(page.locator(".row-title")).toHaveCount(0);
  await field.fill("Entry 99");
  await expect(page.locator(".row-title")).toHaveText("Entry 99");
  await page.waitForTimeout(800);
  await expect(page.locator(".row-title")).toHaveText("Entry 99");
});

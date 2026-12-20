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
        valid ? [2, false, "https://github.com/example/demo"] : [1, true, null],
      );
    },
  );
}

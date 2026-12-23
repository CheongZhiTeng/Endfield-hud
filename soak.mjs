// Exercise real display preferences in an isolated profile. No network images.
export async function soak(page, ready, record, duration = 1800000) {
  const viewport = page.viewportSize();
  const c = await page.context().newCDPSession(page);
  await c.send("Performance.enable");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.waitForSelector(ready);
  const notice = page.locator(".notice-button");
  if (await notice.isVisible()) await notice.click();
  await button("Settings").click();
  await button("Display").click();
  const images = await page.evaluate(() =>
    [1920, 2560, 3840].map((width) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = (width * 9) / 16;
      const ctx = canvas.getContext("2d");
      const g = ctx.createLinearGradient(0, 0, width, canvas.height);
      g.addColorStop(0, "#352016");
      g.addColorStop(1, "#172135");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, canvas.height);
      ctx.fillStyle = "white";
      ctx.font = "120px sans-serif";
      ctx.fillText(String(width), 80, 160);
      return canvas.toDataURL().split(",")[1];
    }),
  );
  const snapshot = async (label) => {
    const { metrics } = await c.send("Performance.getMetrics");
    const stats = Object.fromEntries(
      metrics
        .filter((m) => ["Nodes", "JSHeapUsedSize", "LayoutCount"].includes(m.name))
        .map((m) => [m.name, m.value]),
    );
    const report = {
      label,
      ...stats,
      ...(await page.evaluate(() => ({
        canvas: document.querySelectorAll("canvas").length,
        renderer: document.querySelector("[data-renderer]")?.getAttribute("data-renderer") ?? "css",
      }))),
    };
    record(report);
    console.log(JSON.stringify(report));
  };
  const wallpaper = page.locator(".wallpaper");
  for (let i = 0; i < 50; i++) {
    const portrait = i % 2 === 0;
    await page.setViewportSize({ width: portrait ? 390 : 844, height: portrait ? 844 : 390 });
    const old = await wallpaper.evaluate((el) => el.style.backgroundImage);
    await page.getByLabel("Choose wallpaper").setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(images[(i + 1) % 3], "base64"),
    });
    await page.waitForFunction((old) => {
      const image = document.querySelector(".wallpaper").style.backgroundImage;
      return image && image !== old;
    }, old);
    await page.getByLabel("HUD scale").fill(String(80 + ((i * 7) % 41)));
    await page.getByLabel("Background blur").fill(String(i % 21));
    await page.waitForSelector(ready);
    if (i % 10 === 9) await snapshot(`change-${i + 1}`);
  }
  await button("Apply").click();
  await page.waitForSelector(ready);
  await page.setViewportSize(viewport);
  await page.waitForSelector(ready);
  await page.waitForTimeout(1000);
  await snapshot("start");
  const start = Date.now();
  while (Date.now() - start < duration) {
    const slice = Math.min(60000, duration - (Date.now() - start));
    const fps = await page.evaluate(
      async ({ slice, ready }) => {
        const begin = performance.now();
        let n = 0;
        const hud = document.querySelector(".hud");
        const viewport = document.querySelector(".viewport");
        while (performance.now() - begin < slice) {
          const t = (await new Promise(requestAnimationFrame)) / 1000;
          if (!document.querySelector(ready) || document.hidden)
            throw Error("Lost active renderer");
          hud.dispatchEvent(
            new PointerEvent("pointermove", {
              pointerType: "mouse",
              clientX: innerWidth * (0.5 + 0.4 * Math.sin(t)),
              clientY: innerHeight * (0.5 + 0.3 * Math.cos(t)),
            }),
          );
          viewport.dispatchEvent(
            new WheelEvent("wheel", { deltaY: 8 * Math.sign(Math.sin(t)), cancelable: true }),
          );
          n++;
        }
        return (1000 * n) / (performance.now() - begin);
      },
      { slice, ready },
    );
    await snapshot({ elapsed: Date.now() - start, fps });
  }
}

import { expect, type Page, test } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const display = async (page: Page) => {
  await button(page, "Settings").click();
  await button(page, "Display").click();
};
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".hud")).toBeVisible();
});

test("opening can be interrupted, ambient markers rotate around the dial and reduced motion settles it", async ({
  page,
}) => {
  await page.keyboard.press("Tab");
  await expect(page.locator(".hud")).toHaveAttribute("data-intro", "false");
  const orbit = page.locator(".orbit").first();
  await expect(page.locator(".orbit")).toHaveCount(3);
  const phase = await orbit.evaluate((el) => getComputedStyle(el).transform);
  await expect(orbit).not.toHaveCSS("transform", phase);
  for (const time of [0, 20500, 41000, 61500]) {
    const radius = await orbit.evaluate((el, time) => {
      for (const anim of el.getAnimations()) {
        anim.pause();
        anim.currentTime = time;
      }
      const matrix = (el as SVGGraphicsElement).getScreenCTM();
      const dial = el.closest(".instrument")?.getBoundingClientRect();
      if (!dial) throw Error("Missing instrument");
      if (!matrix) throw Error("No SVG transform");
      return Math.hypot(matrix.e - dial.x - dial.width / 2, matrix.f - dial.y - dial.height / 2);
    }, time);
    expect(radius).toBeLessThan(1);
  }
  await page.mouse.move(100, 100);
  await expect(page.locator(".stage")).not.toHaveCSS("rotate", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(orbit).toHaveCSS("animation-name", "none");
  await expect(page.locator(".stage")).toHaveCSS("rotate", "none");
  await button(page, "Tasks").click();
  await expect(page.locator(".module-info")).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await expect(button(page, "Choose audio")).toBeVisible();
});

test("fast module changes keep a single preview, and disabling it returns to the player", async ({
  page,
}) => {
  await page.locator(".secondary").first().getByRole("button").focus();
  for (const key of ["Enter", "ArrowRight", "Enter", "ArrowDown", "Enter"])
    await page.keyboard.press(key);
  await expect(page.locator(".module-info")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Bookmarks" })).toBeVisible();
  await expect(page.locator(".console")).toContainText("Group saved HTTPS links.");
  await button(page, "Settings").click();
  await page.getByRole("button", { name: /Modules/ }).click();
  await page.getByRole("checkbox", { name: /Bookmarks/ }).uncheck();
  await button(page, "Apply").click();
  await expect(button(page, "Choose audio")).toBeVisible();
  await expect(page.locator(".module-info")).toHaveCount(0);
});

test("preview, discard, save and clear a local wallpaper, with persistent motion settings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const wallpaper = page.locator(".wallpaper");
  const buffer = await page.locator(".album img").screenshot();
  const file = { name: "image.png", mimeType: "image/png", buffer };
  await display(page);
  const picker = page.getByLabel("Choose wallpaper");
  await picker.setInputFiles({ ...file, buffer: Buffer.from("bad") });
  await expect(page.getByRole("alert")).toContainText("Image rejected");
  await picker.setInputFiles(file);
  await expect(wallpaper).toHaveCSS("background-image", /blob:/);
  await button(page, "Cancel").click();
  await expect(wallpaper).not.toHaveCSS("background-image", /blob:/);
  await display(page);
  await picker.setInputFiles(file);
  await expect(button(page, "Remove wallpaper")).toBeVisible();
  await page.getByLabel("Opening animation").uncheck();
  await page.getByLabel("Ambient animation").uncheck();
  await page.getByLabel("Background blur").fill("8");
  await button(page, "Apply").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(wallpaper).toHaveCSS("background-image", /blob:/);
  await expect(wallpaper).toHaveCSS("filter", /blur\(8px\)/);
  await expect(page.locator(".hud")).toHaveAttribute("data-ambient", "false");
  await expect(page.locator(".hud")).toHaveAttribute("data-intro", "false");
  await display(page);
  await button(page, "Restore display defaults").click();
  await button(page, "Apply").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(wallpaper).toHaveCSS("background-image", /gradient/);
  await expect(page.locator(".hud")).toHaveAttribute("data-ambient", "true");
});

// A short, silent 8-bit PCM fixture needs neither network access nor codecs.
function wav(name: string) {
  const samples = 8000 * 16;
  const buffer = Buffer.alloc(44 + samples, 128);
  buffer.write("RIFF");
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(8000, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples, 40);
  return { name, mimeType: "audio/wav", buffer };
}
test("audio plays only on demand and continues across previews and orientation changes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const audio = page.locator("audio");
  const picker = page.locator('input[accept="audio/*"]');
  await picker.setInputFiles([wav("One.wav"), wav("Two.wav")]);
  await expect(audio).toHaveJSProperty("duration", 16);
  await expect(audio).toHaveJSProperty("paused", true);
  await button(page, "Play").click();
  await expect(audio).toHaveJSProperty("paused", false);
  await page.getByLabel("Track position").fill("4");
  await expect
    .poll(() => audio.evaluate((el) => (el as HTMLAudioElement).currentTime))
    .toBeGreaterThanOrEqual(4);
  await button(page, "Next track").click();
  await expect(page.locator(".track strong")).toHaveText("Two");
  await expect(audio).toHaveJSProperty("paused", false);
  await button(page, "Planner").click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(audio).toHaveJSProperty("paused", false);
  await button(page, "Music player").click();
  await button(page, "Pause").click();
  await expect(audio).toHaveJSProperty("paused", true);
  await button(page, "Previous track").click();
  await expect(page.locator(".track strong")).toHaveText("One");
  await picker.setInputFiles({ ...wav("Broken.wav"), buffer: Buffer.from("broken") });
  await expect(page.locator(".track strong")).toHaveText("Cannot play this file");
  await expect(button(page, "Choose audio")).toBeVisible();
});

test("native frame meter is opt-in and automatic keeps full motion", async ({ page }) => {
  await expect(page.locator("#frame-monitor")).toHaveCount(0);
  await page.goto("/?perf=120");
  await expect(page.locator(".stage")).toBeVisible();
  await page.mouse.move(120, 100);
  await expect(page.locator("#frame-monitor")).toHaveText(/FPS \/ 120 .*P95 \d+\.\d ms/);
  await expect(page.locator(".hud")).toHaveAttribute("data-low", "false");
  await expect(page.locator(".glint")).toBeVisible();
  await expect(page.locator(".instrument")).not.toHaveCSS("translate", "none");
  await expect(page.locator(".tick-track")).toHaveCSS("animation-timing-function", "linear");
});

test("the 60 dial ticks keep their radius, spacing and phase across the compositor strips", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.locator('.hud[data-intro="false"]').waitFor();
  const track = page.locator(".tick-track");
  await expect(track.locator("path")).toHaveCount(60);
  const maxError = await track.evaluate((el) => {
    const dial = document.querySelector<SVGSVGElement>(".instrument > svg.bezel");
    const inverse = dial?.getScreenCTM()?.inverse();
    const animation = el.getAnimations()[0];
    if (!inverse || !animation) throw Error("Missing animated track");
    animation.pause();
    let error = 0;
    for (const ms of [0, 22500, 45000]) {
      animation.currentTime = ms;
      for (const tick of el.querySelectorAll("path")) {
        const matrix = tick.getScreenCTM();
        if (!matrix) throw Error("Missing tick projection");
        const index = Number(tick.style.getPropertyValue("--tick"));
        const angle = 2 * Math.PI * (index / 60 - ms / 180000);
        const point = new DOMPoint(402, 0).matrixTransform(matrix).matrixTransform(inverse);
        error = Math.max(
          error,
          Math.hypot(point.x - 500 - 402 * Math.cos(angle), point.y - 500 - 402 * Math.sin(angle)),
        );
      }
    }
    return error;
  });
  expect(maxError).toBeLessThan(0.1);
});

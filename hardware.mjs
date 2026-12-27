export function requireGPU(device) {
  const software = /swiftshader|llvmpipe|softpipe|software|basic render|warp\b|virtualbox|vmware/i;
  if (
    !device.renderer ||
    software.test(device.renderer) ||
    device.compositing !== "enabled" ||
    !device.raster?.startsWith("enabled") ||
    !device.webgl?.startsWith("enabled")
  )
    throw Error(
      "Hardware GPU, compositing, rasterization and WebGL are required. Check Chrome graphics acceleration.",
    );
}
export async function screenProbe(browser) {
  const p = await browser.newPage({ viewport: null });
  try {
    await p.bringToFront();
    const result = await p.evaluate(async () => {
      const g = document.createElement("canvas").getContext("webgl2");
      const ext = g?.getExtension("WEBGL_debug_renderer_info");
      const gl = ext && g.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      const t = [];
      for (let i = 0; i < 150; i++) t.push(await new Promise(requestAnimationFrame));
      const dt = t
        .slice(20)
        .map((value, i) => value - t[i + 19])
        .sort((a, b) => a - b);
      return {
        width: screen.width,
        height: screen.height,
        visibleWidth: innerWidth,
        visibleHeight: innerHeight,
        dpr: devicePixelRatio,
        gl,
        callbackHz: 1000 / dt[65],
        visible: !document.hidden,
      };
    });
    return result;
  } finally {
    await p.close();
  }
}
export function requireScreen(s, width, height, target) {
  if (
    !s.visible ||
    !s.gl ||
    /swiftshader|llvmpipe|software|basic render|warp\b/i.test(s.gl) ||
    s.width !== width ||
    s.height !== height ||
    s.visibleWidth < width ||
    s.visibleHeight < height ||
    s.dpr !== 1 ||
    !Number.isFinite(s.callbackHz) ||
    s.callbackHz < target * 0.97
  )
    throw Error("Check physical display size, refresh rate, 100% scaling and WebGL2.");
}

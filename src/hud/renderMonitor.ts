import { frames } from "./frames";

// Opt-in, local only. Keep geometry and control IDs, never labels or user input.
function sample(root: HTMLElement) {
  const view = window.visualViewport;
  const { pitch, yaw, revision } = frames.state;
  const nodes = root.querySelectorAll<HTMLElement>(
    ".scene,.stage,.clock,.profile,.instrument,.console,.viewport,.surface:enabled,.settings,.settings-body",
  );
  const modal = document.querySelector(":modal");
  const bounds = Array.from(nodes, (element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const hit =
      element.matches("button") && !modal
        ? element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        : undefined;
    return {
      id: element.dataset.id ?? element.className,
      rect: [x, y, width, height].map(Math.round),
      visible: style.visibility === "visible" && +style.opacity > 0 && width > 0 && height > 0,
      hit,
    };
  });
  return {
    ms: Math.round(performance.now()),
    layout: [innerWidth, innerHeight],
    visual: view && [view.width, view.height, view.offsetLeft, view.offsetTop, view.scale],
    dpr: devicePixelRatio,
    rotated: root.dataset.rotated,
    pitch,
    yaw,
    revision,
    renderer: root.querySelector<HTMLElement>("[data-renderer]")?.dataset.renderer ?? "css",
    bounds,
  };
}

export function monitor(root: HTMLElement, isolate: string | null) {
  const meter = document.createElement("output");
  meter.id = "render-monitor";
  meter.setAttribute("aria-live", "off");
  meter.style.cssText =
    "position:fixed;top:0;left:0;pointer-events:none;z-index:1000;background:#000c;color:#ffed78;font:11px monospace";
  const style = document.createElement("style");
  // Change just one rendering variable per comparison.
  if (isolate === "camera")
    style.textContent = ".hud .stage{rotate:none!important;translate:none!important}";
  if (isolate === "mask") style.textContent = ".hud :is(.housing,.viewport){mask-image:none}";
  if (isolate === "layers") style.textContent = ".hud *,.hud *::before{will-change:auto!important}";
  document.head.append(style);
  document.body.append(meter);
  const history: ReturnType<typeof sample>[] = [];
  const read = () => sample(root);
  const diagnostics = { read, history };
  Object.assign(window, { hudRender: diagnostics });
  function update() {
    if (document.hidden) return;
    const frame = read();
    history.push(frame);
    if (history.length > 60) history.shift();
    const buttons = frame.bounds.filter((box) => box.hit !== undefined);
    const hits = buttons.filter((box) => box.hit).length;
    meter.textContent = `${root.clientWidth}×${root.clientHeight} @${frame.dpr} ${frame.rotated === "true" ? 90 : 0}° ${frame.renderer} · ${frame.pitch.toFixed(1)}/${frame.yaw.toFixed(1)}° · hit ${hits}/${buttons.length}`;
  }
  update();
  const timer = window.setInterval(update, 500);
  return () => {
    clearInterval(timer);
    style.remove();
    meter.remove();
    Reflect.deleteProperty(window, "hudRender");
  };
}

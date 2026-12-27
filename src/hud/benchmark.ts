export const renderers = ["css", "webgl2", "webgl2-full", "webgl2-transfer"] as const;
export type Mode = (typeof renderers)[number];
export const scenarios = [
  "idle",
  "pointer",
  "wheel",
  "combined",
  "modules",
  "settings",
  "data",
  "mobile",
] as const;
export type Scenario = (typeof scenarios)[number];
export const quickSeconds: Record<Scenario, number> = {
  idle: 10,
  pointer: 20,
  wheel: 15,
  combined: 20,
  modules: 20,
  settings: 15,
  data: 15,
  mobile: 20,
};
export function selector(mode: Mode) {
  const control = {
    css: ".glint",
    webgl2: '.dial-face[data-renderer="webgl2"] canvas',
    "webgl2-full": '.instrument[data-surface="direct"] canvas',
    "webgl2-transfer": '.instrument[data-surface="transfer"] canvas',
  };
  return `.hud[data-intro="false"][data-low="false"][data-ambient="true"] ${control[mode]}`;
}
// Executed inside the benchmark page. No per-frame round trips over CDP.
export async function sample(
  {
    scenario,
    mode,
    length,
    ids = [],
  }: {
    scenario: Scenario;
    mode: Mode;
    length: number;
    ids?: string[];
  },
  live?: {
    document: Document;
    signal: AbortSignal;
    report: (elapsed: number, fps: number) => void;
  },
) {
  const doc = live?.document ?? document;
  const win = doc.defaultView;
  if (!win) throw Error("Detached scene");
  const { innerWidth, innerHeight } = win;
  let reported = 0,
    count = 0;
  const hud = doc.querySelector<HTMLElement>(".hud");
  const menu = hud?.querySelector<HTMLElement>(".viewport");
  const stage = hud?.querySelector<HTMLElement>(".stage");
  const face = hud?.querySelector<HTMLElement>(".dial-face");
  const ring = hud?.querySelector<HTMLElement>(".instrument");
  if (!hud || !menu || !stage || !face || !ring) throw Error("Missing benchmark scene");
  const gaps: number[] = [];
  const startingPose = stage.style.translate;
  let moved = false;
  let moduleIndex = 0;
  const visited = new Set();
  let previous = 0,
    scrolled = false,
    action = -1,
    selectModule = false,
    activeTouch = false;
  const begin = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
  let last = begin;
  while (true) {
    live?.signal.throwIfAborted();
    const actual =
      ring.dataset.surface === "transfer"
        ? "webgl2-transfer"
        : (ring.dataset.renderer ?? face.dataset.renderer ?? "css");
    if (
      doc.hidden ||
      !hud.isConnected ||
      hud.dataset.ambient !== "true" ||
      win.innerWidth !== innerWidth ||
      win.innerHeight !== innerHeight ||
      hud.dataset.low !== "false" ||
      actual !== mode
    )
      throw Error("Interrupted or fallback sample");
    if (last - begin >= length) break;
    const t = (last - begin) / 1000;
    if (scenario === "pointer" || scenario === "combined" || scenario === "mobile") {
      const touch = scenario === "mobile";
      hud.dispatchEvent(
        new win.PointerEvent(touch && !activeTouch ? "pointerdown" : "pointermove", {
          isPrimary: true,
          pointerId: 5,
          pointerType: touch ? "touch" : "mouse",
          clientX: innerWidth * (0.5 + 0.37 * Math.sin(3 * t)),
          clientY: innerHeight * (0.5 + 0.32 * Math.cos(2 * t)),
        }),
      );
      moved ||= stage.style.translate !== startingPose;
      activeTouch = touch;
    }
    if (scenario === "wheel" || scenario === "combined") {
      const offset = 360 * (1 - Math.cos(t * Math.PI));
      menu.dispatchEvent(
        new win.WheelEvent("wheel", { deltaY: offset - previous, cancelable: true, bubbles: true }),
      );
      previous = offset;
      scrolled ||= menu.dataset.fadeTop === "true";
    }
    if (Math.floor(t * 2) !== action) {
      action = Math.floor(t * 2);
      if (scenario === "modules") {
        selectModule = true;
      }
      if (scenario === "data" || scenario === "settings") {
        const field =
          scenario === "data"
            ? doc.querySelector<HTMLInputElement>('input[aria-label="Search"]')
            : (doc.querySelector<HTMLInputElement>('input[aria-label="Background brightness"]') ??
              doc.querySelector<HTMLInputElement>('dialog input[type="range"]'));
        if (!field || field.disabled) throw Error(`Missing benchmark field for ${scenario}`);
        Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value")?.set?.call(
          field,
          scenario === "data" ? (action % 2 ? "note" : "") : String(80 + (action % 20)),
        );
        field.dispatchEvent(new win.Event("input", { bubbles: true }));
      }
    }
    if (scenario === "modules" && selectModule) {
      const id = ids[moduleIndex];
      if (!id) throw Error("Missing module ID");
      const button = menu.querySelector<HTMLButtonElement>(
        `.secondary button[data-id="${id}"]:enabled`,
      );
      if (button) {
        button.click();
        visited.add(id);
        moduleIndex = (moduleIndex + 1) % ids.length;
        selectModule = false;
      } else {
        const active = menu.querySelectorAll("button:enabled");
        // The last row has only a left tile. Down from the right would stay put.
        const lastButton = active[active.length - 2];
        lastButton?.dispatchEvent(
          new win.KeyboardEvent("keydown", {
            key: moduleIndex === 0 ? "Home" : "ArrowDown",
            bubbles: true,
          }),
        );
      }
    }
    const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    gaps.push(now - last);
    if (live && now - begin - reported >= 500) {
      live.report(now - begin, (1000 * (gaps.length - count)) / (now - begin - reported));
      reported = now - begin;
      count = gaps.length;
    }
    last = now;
  }
  if (scenario === "modules" && length >= 20000 && visited.size !== ids.length)
    throw Error(`Incomplete module traversal: ${visited.size}`);
  if (activeTouch)
    win.dispatchEvent(new win.PointerEvent("pointerup", { pointerType: "touch", pointerId: 5 }));
  if ((scenario === "pointer" || scenario === "combined" || scenario === "mobile") && !moved)
    throw Error("Camera did not respond");
  if ((scenario === "wheel" || scenario === "combined") && !scrolled)
    throw Error("Menu did not scroll");
  return { gaps, visited: visited.size };
}

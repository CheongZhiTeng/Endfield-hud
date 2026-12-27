import { type RefObject, useLayoutEffect, useRef } from "react";
import { frames } from "../hud/frames";
import { cameraRotation } from "../navigation/camera";
import type { Display } from "./display";
import { axis, gravity, localAxes, supported } from "./orientation";
import { followWeight } from "./quality";
import type { HudViewport } from "./viewport";

export function useCamera(
  stage: RefObject<HTMLDivElement | null>,
  disabled: boolean,
  editing: boolean,
  display: Display,
  viewport: HudViewport,
  compact: boolean,
  calibration: number,
  fallback: () => void,
) {
  const { perspective, parallax, animation, smoothing, sensitivity, sensor, quality, reflections } =
    display;

  const { rotated } = viewport;
  const origin = useRef<
    { angles: readonly [number, number]; calibration: number; rotated: boolean } | undefined
  >(undefined);
  useLayoutEffect(() => {
    const node = stage.current;
    const root = node?.closest<HTMLElement>(".hud");
    if (!node || !root) return;
    const wallpaper = root.querySelector<HTMLElement>(".wallpaper-pan");
    const reflection = reflections ? node.querySelector<HTMLElement>(".glint") : null;
    const planes = (
      [
        [wallpaper, -42, -28],
        [node, 27, 19],
        [node.querySelector<HTMLElement>(".trace-pan"), -3, -2],
        [node.querySelector<HTMLElement>(".instrument"), -17, -12],
        [node.querySelector<HTMLElement>(".dial-face"), 4, 4],
        [node.querySelector<HTMLElement>(".console"), 5, 4],
        [node.querySelector<HTMLElement>(".profile"), 3, 2],
        [node.querySelector<HTMLElement>(".clock"), 3, 2],
        [reflection, 180, 115],
      ] as const
    ).map(([element, dx, dy]) => ({ element, dx, dy, previous: undefined as string | undefined }));
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0,
      frame = 0,
      last = 0,
      locked = false;
    const low = quality === "low";
    root.dataset.low = String(low);
    root.dataset.tier = low ? "2" : "0";
    const strength = (animation / 100) * (compact ? 0.52 : 1);
    const angle = (strength * perspective) / 100;
    const depth = (parallax / 100) * strength;
    let lastX = NaN,
      lastY = NaN;
    function paint() {
      if (!node) return;
      if (x === lastX && y === lastY) return;
      lastX = x;
      lastY = y;
      const pose = frames.state;
      pose.pitch = -y * 5 * angle;
      pose.yaw = x * 7 * angle;
      pose.x = x;
      pose.y = y;
      pose.revision++;
      // The pose guard already rejects duplicate rotations. Reading CSSOM
      // here would serialize the browser's normalized angle on every frame.
      node.style.rotate = cameraRotation(pose.pitch, pose.yaw, x * 1.2 * angle);
      pose.faceX = x * 4 * depth;
      pose.faceY = y * 4 * depth;
      pose.intensity = animation / 100;
      pose.lightX = x * 180 * depth;
      pose.lightY = y * 115 * depth;
      for (const plane of planes) {
        const { element, dx, dy } = plane;
        if (!element) continue;
        if (element === reflection && pose.glActive) {
          // The GL fallback restores this transform on context loss.
          plane.previous = undefined;
          continue;
        }
        const active = !low || element === node || element === wallpaper;
        const translate =
          active && (x || y)
            ? `${(x * dx * depth).toFixed(3)}px ${(y * dy * depth).toFixed(3)}px`
            : "";
        if (plane.previous === translate) continue;
        element.style.translate = translate;
        plane.previous = translate;
      }
    }
    // Coalesce all pointer/sensor input for the next display refresh.
    // Settling cancels the loop; CSS continues animating the ambient layers.
    function stop() {
      frames.cancel(frame);
      frame = last = 0;
    }
    function draw(time: number) {
      const elapsed = last ? time - last : 0;
      last = time;
      const distance = Math.hypot(tx - x, ty - y);
      const k = followWeight(elapsed, distance, smoothing);
      x += (tx - x) * k;
      y += (ty - y) * k;
      if (distance * (1 - k) < 0.001) {
        x = tx;
        y = ty;
        stop();
      } else frame = frames.request(draw);
      paint();
    }
    function aim(a = 0, b = 0) {
      if (locked) return;
      tx = Math.max(-1, Math.min(1, a));
      ty = Math.max(-1, Math.min(1, b));
      if (!frame && Math.hypot(x - tx, y - ty) > 0.002) {
        // Start responding in the input task. Do not assume a 60 Hz display.
        const first = followWeight(8, Math.hypot(x - tx, y - ty), smoothing);
        x += (tx - x) * first;
        y += (ty - y) * first;
        paint();
        last = performance.now();
        frame = frames.request(draw);
      }
    }
    function point(e: PointerEvent) {
      aim(
        ...localAxes(
          (2 * (e.clientX - viewport.x)) / viewport.width - 1,
          (2 * (e.clientY - viewport.y)) / viewport.height - 1,
          rotated ? 90 : 0,
        ),
      );
    }
    let touch: number | undefined;
    let pointer: number | undefined;
    function down(e: PointerEvent) {
      if (!e.isPrimary) return;
      pointer = e.pointerId;
      const control = (e.target as Element).closest(
        ".viewport, button, input, dialog,select,textarea,label",
      );
      locked = !!control || e.pointerType === "mouse";
      if (locked) {
        stop();
        touch = undefined;
        return;
      }
      if (sensor !== "sensor") {
        touch = e.pointerId;
        point(e);
      }
    }
    function move(e: PointerEvent) {
      if ((e.pointerType === "mouse" && !e.buttons) || touch === e.pointerId) point(e);
    }
    function up(e: PointerEvent) {
      if (e.pointerId === pointer) {
        pointer = undefined;
        locked = false;
        touch = undefined;
      }
    }
    function reset() {
      pointer = undefined;
      locked = false;
      touch = undefined;
      aim();
    }
    function leave(e: PointerEvent) {
      if (e.pointerType === "mouse" && !e.buttons) reset();
    }
    if (
      sensor !== "sensor" ||
      rotated !== origin.current?.rotated ||
      origin.current?.calibration !== calibration
    )
      origin.current = undefined;
    let timeout = 0;
    let lastReading = performance.now();
    function watchdog() {
      const remaining = 3000 - (performance.now() - lastReading);
      if (remaining > 0) timeout = window.setTimeout(watchdog, Math.ceil(remaining));
      else if (!document.hidden) fallback();
    }
    function orient(e: DeviceOrientationEvent) {
      if (
        e.beta === null ||
        e.gamma === null ||
        !Number.isFinite(e.beta) ||
        !Number.isFinite(e.gamma)
      )
        return;
      lastReading = performance.now();
      const g = gravity(e.beta, e.gamma);
      origin.current ??= { angles: g, calibration, rotated };
      const base = origin.current.angles;
      const angle = (screen.orientation?.angle ?? 0) + (rotated ? 90 : 0);
      aim(
        ...localAxes(axis(g[0] - base[0], sensitivity), axis(g[1] - base[1], sensitivity), angle),
      );
    }
    function center() {
      origin.current = undefined;
      reset();
    }
    paint();
    if (disabled || editing || (!perspective && !parallax)) {
      origin.current = undefined;
      return;
    }
    if (sensor === "sensor") {
      if (!supported()) {
        fallback();
        return;
      }
      window.addEventListener("deviceorientation", orient);
      screen.orientation?.addEventListener("change", center);
      timeout = window.setTimeout(watchdog, 3000);
    }

    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", reset);
    return () => {
      stop();
      clearTimeout(timeout);
      window.removeEventListener("deviceorientation", orient);
      screen.orientation?.removeEventListener("change", center);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", reset);
    };
  }, [
    stage,
    disabled,
    editing,
    animation,
    perspective,
    parallax,
    smoothing,
    quality,
    viewport,
    rotated,
    compact,
    sensor,
    sensitivity,
    calibration,
    fallback,
    reflections,
  ]);
}

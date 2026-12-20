import { type RefObject, useLayoutEffect, useRef } from "react";
import { cameraRotation } from "../navigation/camera";
import type { Display } from "./display";
import { axis, gravity, localAxes, supported } from "./orientation";
import { adaptiveQuality, type Tier } from "./quality";

export function useCamera(
  stage: RefObject<HTMLDivElement | null>,
  disabled: boolean,
  editing: boolean,
  display: Display,
  rotated: boolean,
  compact: boolean,
  calibration: number,
  fallback: () => void,
) {
  const { perspective, parallax, animation, smoothing, sensitivity, sensor, quality, reflections } =
    display;
  const autoTier = useRef<Tier>(0);
  const origin = useRef<
    { angles: readonly [number, number]; calibration: number; rotated: boolean } | undefined
  >(undefined);
  useLayoutEffect(() => {
    const node = stage.current;
    const root = node?.closest<HTMLElement>(".hud");
    if (!node || !root) return;
    const wallpaper = root.querySelector<HTMLElement>(".wallpaper");
    const reflection = reflections ? node.querySelector<HTMLElement>(".glint") : null;
    const planes = [
      [wallpaper, -42, -28],
      [node, 27, 19],
      [node.querySelector<SVGSVGElement>(".traces"), -3, -2],
      [node.querySelector<HTMLElement>(".instrument"), -17, -12],
      [node.querySelector<HTMLElement>(".dial-face"), 4, 4],
      [node.querySelector<HTMLElement>(".console"), 5, 4],
      [node.querySelector<HTMLElement>(".profile"), 3, 2],
      [node.querySelector<HTMLElement>(".clock"), 3, 2],
      [reflection, 180, 115],
    ] as const;
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0,
      frame = 0,
      last = 0,
      locked = false;
    let tier: Tier = quality === "auto" ? autoTier.current : quality === "high" ? 0 : 2;
    const applyQuality = () => {
      root.dataset.tier = String(tier);
      root.dataset.low = String(tier === 2);
    };
    applyQuality();
    const strength = (animation / 100) * (compact ? 0.52 : 1);
    function paint() {
      if (!node) return;
      const angle = (strength * perspective) / 100;
      node.style.rotate = cameraRotation(-y * 5 * angle, x * 7 * angle);
      node.style.transform = x && angle ? `rotateZ(${x * 1.2 * angle}deg)` : "";
      const depth = (parallax / 100) * strength;
      for (const [el, dx, dy] of planes) {
        if (!el) continue;
        // Separately moving descendants force repeated rasterization of a
        // perspective-transformed scene on software renderers. Keep two planes.
        const active = tier === 0 || el === node || el === wallpaper;
        el.style.translate = active && (x || y) ? `${x * dx * depth}px ${y * dy * depth}px` : "";
      }
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = last = 0;
    }
    function draw(time: number) {
      const dt = last ? time - last : 16;
      last = time;
      const k = 1 - Math.exp(-Math.min(dt, 100) / (15 + smoothing * 0.82));
      x += (tx - x) * k;
      y += (ty - y) * k;
      if (Math.hypot(tx - x, ty - y) < 0.003) {
        x = tx;
        y = ty;
        stop();
      } else frame = requestAnimationFrame(draw);
      paint();
    }
    function aim(a = 0, b = 0) {
      if (locked) return;
      tx = Math.max(-1, Math.min(1, a));
      ty = Math.max(-1, Math.min(1, b));
      if (!frame && Math.hypot(x - tx, y - ty) > 0.002) frame = requestAnimationFrame(draw);
    }
    function point(e: PointerEvent) {
      aim(
        ...localAxes(
          (2 * e.clientX) / innerWidth - 1,
          (2 * e.clientY) / innerHeight - 1,
          rotated ? 90 : 0,
        ),
      );
    }
    let touch: number | undefined;
    function down(e: PointerEvent) {
      const control = (e.target as Element).closest(".viewport, button, input, dialog,select");
      locked = !!control || !e.isPrimary || e.pointerType === "mouse";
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
      if (e.isPrimary) {
        locked = false;
        touch = undefined;
      }
    }
    function reset() {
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
    function orient(e: DeviceOrientationEvent) {
      if (
        e.beta === null ||
        e.gamma === null ||
        !Number.isFinite(e.beta) ||
        !Number.isFinite(e.gamma)
      )
        return;
      clearTimeout(timeout);
      timeout = window.setTimeout(fallback, 3000);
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
    if (disabled || editing || (!perspective && !parallax)) return;
    if (sensor === "sensor") {
      if (!supported()) {
        fallback();
        return;
      }
      window.addEventListener("deviceorientation", orient);
      screen.orientation?.addEventListener("change", center);
      timeout = window.setTimeout(fallback, 3000);
    }
    // Also sample idle and scrolling frames, which do not drive pointer updates.
    let sample = 0;
    if (quality === "auto") {
      const evaluate = adaptiveQuality(tier);
      let start = performance.now(),
        frames = 0;
      const measure = (time: number) => {
        frames++;
        const elapsed = time - start;
        if (elapsed >= 1000) {
          const next = evaluate((frames * 1000) / elapsed);
          if (next !== tier) {
            autoTier.current = tier = next;
            applyQuality();
            paint();
          }
          start = time;
          frames = 0;
        }
        sample = requestAnimationFrame(measure);
      };
      sample = requestAnimationFrame(measure);
    }
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", reset);
    return () => {
      stop();
      cancelAnimationFrame(sample);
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
    rotated,
    compact,
    sensor,
    sensitivity,
    calibration,
    fallback,
    reflections,
  ]);
}

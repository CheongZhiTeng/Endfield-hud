import { type RefObject, useLayoutEffect } from "react";
import { cameraRotation } from "../navigation/camera";
import type { Display } from "./display";

// Project the actual button surfaces. Keep pointer input and drawing on the same plane.
export function useCamera(
  stage: RefObject<HTMLDivElement | null>,
  disabled: boolean,
  editing: boolean,
  display: Display,
) {
  const { perspective, parallax, animation } = display;
  useLayoutEffect(() => {
    const node = stage.current;
    const scene = node?.parentElement;
    if (!node || !scene) return;
    const root = scene.parentElement;
    if (!root) return;
    // Only touch the compositor layers. Inherited custom properties would
    // invalidate every label and dial tick on each pointer frame.
    const planes = [
      [root.querySelector<HTMLElement>(".wallpaper"), -19, -14],
      [node, 5, 4],
      [node.querySelector<HTMLElement>(".instrument"), -4, -3],
      [node.querySelector<HTMLElement>(".console"), 8, 6],
    ] as const;
    let frame = 0,
      previous = 0,
      x = 0,
      y = 0,
      targetX = 0,
      targetY = 0;
    function paint() {
      if (!node || !root) return;
      const strength = animation / 100;
      node.style.rotate = cameraRotation(
        ((-y * 3 * perspective) / 100) * strength,
        ((x * 5 * perspective) / 100) * strength,
      );
      const depth = (parallax * strength) / 100;
      for (const [el, dx, dy] of planes) {
        if (el) el.style.translate = x || y ? `${x * dx * depth}px ${y * dy * depth}px` : "";
      }
    }
    function draw(t: number) {
      const blend = 1 - Math.exp(-Math.min(80, previous ? t - previous : 16) / 62);
      previous = t;
      x += (targetX - x) * blend;
      y += (targetY - y) * blend;
      if (Math.hypot(targetX - x, targetY - y) < 0.002) {
        x = targetX;
        y = targetY;
        frame = previous = 0;
      } else frame = requestAnimationFrame(draw);
      paint();
    }
    function aim(nextX = 0, nextY = 0) {
      targetX = nextX;
      targetY = nextY;
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function move(e: PointerEvent) {
      if (e.pointerType === "mouse" && !e.buttons)
        aim((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    }
    function freeze() {
      cancelAnimationFrame(frame);
      frame = previous = 0;
    }
    function reset() {
      aim();
    }
    paint();
    if (disabled || editing || (!perspective && !parallax)) return;
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerdown", freeze);
    root.addEventListener("pointerleave", reset);
    window.addEventListener("blur", reset);
    return () => {
      freeze();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerdown", freeze);
      root.removeEventListener("pointerleave", reset);
      window.removeEventListener("blur", reset);
    };
  }, [stage, disabled, editing, perspective, parallax, animation]);
}

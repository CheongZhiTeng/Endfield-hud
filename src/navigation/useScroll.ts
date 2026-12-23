import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { frames } from "../hud/frames";
import { wheelPixels } from "./input";
import { ScrollMotion, touchVelocity } from "./motion";

const seconds = () => performance.now() / 1000;
interface Drag {
  id: number;
  start: number;
  last: number;
  scale: number;
  velocity: number;
  time: number;
}

export function useScroll(hidden: number, viewport: number, reduced: boolean, rotated = false) {
  const element = useRef<HTMLDivElement>(null);
  const [motion] = useState(() => new ScrollMotion());
  const [position, setPosition] = useState(1);
  // The lab consumes every sample. The HUD paints transforms directly and
  // asks React to rebind only at row, focusability or edge transitions.
  const paint = useRef<((value: number) => boolean) | null>(null);
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);

  const update = useCallback(
    function draw() {
      frames.cancel(frame.current);
      const next = motion.advance(seconds());
      if (!paint.current || paint.current(next)) setPosition(next);
      if (motion.animating) frame.current = frames.request(draw);
    },
    [motion],
  );

  const jump = useCallback(
    (offset: number) => {
      motion.reset(hidden ? 1 - offset / hidden : 1);
      update();
    },
    [motion, hidden, update],
  );

  const scroll = useCallback(
    (pixels: number) => {
      if (!hidden) return;
      motion.scroll(-pixels / hidden, hidden, seconds(), reduced);
      update();
    },
    [hidden, reduced, motion, update],
  );

  useEffect(() => {
    const node = element.current;
    if (!node) return;
    if (reduced || motion.animating || drag.current) jump((1 - motion.target) * hidden);
    drag.current = null;
    let height = 0,
      revision = -1,
      sum = 0,
      pending = 0;
    function invalidate() {
      height = 0;
    }
    const resize = new ResizeObserver(invalidate);
    resize.observe(node);
    const scaleChange = new MutationObserver(invalidate);
    const scene = node.closest(".scene");
    if (scene) scaleChange.observe(scene, { attributes: true, attributeFilter: ["style"] });
    function flush() {
      const delta = sum;
      pending = sum = 0;
      if (delta && !drag.current?.scale) scroll(delta);
    }
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || !hidden || !node || drag.current?.scale) return;
      if (!height || revision !== frames.state.revision) {
        const box = node.getBoundingClientRect();
        height = rotated ? box.width : box.height;
        revision = frames.state.revision;
      }
      if (!height) return;
      const pixels = wheelPixels(event.deltaY, event.deltaMode, height);
      if (pixels) {
        event.preventDefault();
        sum += (pixels * viewport) / height;
        if (reduced) flush();
        else if (!pending) pending = frames.request(flush);
      }
    }
    // A browser fling after a captured drag can consume the next tap.
    function preventFling(event: TouchEvent) {
      if (event.touches.length === 1 && drag.current?.scale && event.cancelable)
        event.preventDefault();
    }
    node.addEventListener("touchmove", preventFling, { passive: false });
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      frames.cancel(pending);
      resize.disconnect();
      scaleChange.disconnect();
      node.removeEventListener("touchmove", preventFling);
      node.removeEventListener("wheel", wheel);
      frames.cancel(frame.current);
    };
  }, [hidden, motion, scroll, viewport, reduced, jump, rotated]);

  // A clockwise quarter turn maps local down to screen left.
  function coordinate(event: PointerEvent) {
    return rotated ? -event.clientX : event.clientY;
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    if (hidden)
      drag.current = {
        id: event.pointerId,
        start: coordinate(event),
        last: coordinate(event),
        scale: 0,
        velocity: 0,
        time: event.timeStamp / 1000,
      };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const pointer = drag.current;
    if (!pointer || event.pointerId !== pointer.id) return;
    const current = coordinate(event);
    if (!pointer.scale) {
      if (Math.abs(current - pointer.start) < 5) return;
      // The HUD camera is locked for the duration of a menu gesture.
      const box = event.currentTarget.getBoundingClientRect();
      const height = rotated ? box.width : box.height;
      if (!height) return;
      pointer.scale = viewport / height;
      event.currentTarget.setPointerCapture(pointer.id);
      suppressClick.current = true;
    }
    const delta = (current - pointer.last) * pointer.scale;
    pointer.last = current;
    const sample = event.timeStamp / 1000;
    if (event.pointerType === "touch")
      pointer.velocity = touchVelocity(pointer.velocity, delta, sample - pointer.time);
    pointer.time = sample;
    motion.drag(delta / hidden, hidden, seconds(), reduced);
    update();
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    const { scale, velocity, time } = drag.current;
    drag.current = null;
    if (!scale) return;
    if (event.type === "pointercancel") motion.reset(motion.position);
    else {
      const now = seconds();
      motion.release(now);
      if (
        event.type === "pointerup" &&
        !reduced &&
        event.timeStamp / 1000 - time < 0.09 &&
        Math.abs(velocity) > 130 &&
        motion.position > 0 &&
        motion.position < 1
      ) {
        const travel = Math.max(-viewport * 0.8, Math.min(viewport * 0.8, velocity * 0.115));
        motion.scroll(travel / hidden, hidden, now);
      }
    }
    update();
  }
  return {
    motion,
    paint,
    position,
    jump,
    scroll,
    handlers: {
      ref: element,
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
        if (event.target === event.currentTarget) finish(event);
      },
      onPointerLeave(event: PointerEvent<HTMLDivElement>) {
        if (!drag.current?.scale) finish(event);
      },
      onClickCapture(event: React.MouseEvent) {
        if (suppressClick.current && event.detail > 0) {
          event.stopPropagation();
          event.preventDefault();
        }
        suppressClick.current = false;
      },
    },
  };
}

import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { wheelPixels } from "./input";
import { ScrollMotion } from "./motion";

const seconds = () => performance.now() / 1000;
interface Drag {
  id: number;
  start: number;
  last: number;
  active: boolean;
}

export function useScroll(hidden: number, viewport: number, reduced: boolean, rotated = false) {
  const element = useRef<HTMLDivElement>(null);
  const [motion] = useState(() => new ScrollMotion());
  const [position, setPosition] = useState(1);
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);

  const update = useCallback(
    function draw() {
      cancelAnimationFrame(frame.current);
      setPosition(motion.advance(seconds()));
      if (motion.animating) frame.current = requestAnimationFrame(draw);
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
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || !hidden || !node || drag.current?.active) return;
      const box = node.getBoundingClientRect();
      const height = rotated ? box.width : box.height;
      if (!height) return;
      const pixels = wheelPixels(event.deltaY, event.deltaMode, height);
      if (pixels) {
        event.preventDefault();
        scroll((pixels * viewport) / height);
      }
    }
    // A browser fling after a captured drag can consume the next tap.
    function preventFling(event: TouchEvent) {
      if (event.touches.length === 1 && drag.current?.active && event.cancelable)
        event.preventDefault();
    }
    node.addEventListener("touchmove", preventFling, { passive: false });
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      node.removeEventListener("touchmove", preventFling);
      node.removeEventListener("wheel", wheel);
      cancelAnimationFrame(frame.current);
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
        active: false,
      };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const pointer = drag.current;
    if (!pointer || event.pointerId !== pointer.id) return;
    const current = coordinate(event);
    if (!pointer.active) {
      if (Math.abs(current - pointer.start) < 5) return;
      event.currentTarget.setPointerCapture(pointer.id);
      pointer.active = true;
      suppressClick.current = true;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const delta = ((current - pointer.last) * viewport) / (rotated ? box.width : box.height);
    pointer.last = current;
    motion.drag(delta / hidden, hidden, seconds(), reduced);
    update();
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    const active = drag.current.active;
    drag.current = null;
    if (!active) return;
    if (event.type === "pointercancel") motion.reset(motion.position);
    else motion.release(seconds());
    update();
  }
  return {
    motion,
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
        if (!drag.current?.active) finish(event);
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

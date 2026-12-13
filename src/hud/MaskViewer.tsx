import { useEffect, useRef, useState } from "react";

const uid = "026f836e9cfc458fa7aa98afd27cb976";
const title = "[Arknights: Endfield] Endmin Mask";
const source = `https://sketchfab.com/3d-models/arknights-endfield-endmin-mask-${uid}`;
const embed = `https://sketchfab.com/models/${uid}/embed?autostart=1&transparent=1`;

// Keep external browsing opt-in, even in the development preview. The viewer
// owns model rendering, credit and camera controls. Unmount to stop playback.
export function MaskViewer() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        setOpen(false);
        toggle.current?.focus({ preventScroll: true });
      }
    }
    function hide() {
      if (document.hidden) setOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [open]);

  return (
    <section className="mask-viewer" aria-label="Endmin Mask" data-open={open}>
      {open ? (
        <iframe
          className="mask-frame"
          src={embed}
          title={title}
          referrerPolicy="no-referrer"
          allow="autoplay; fullscreen; xr-spatial-tracking"
        />
      ) : (
        <svg
          className="mask-symbol"
          aria-hidden="true"
          viewBox="0 0 200 200"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        >
          <path fill="#202224" d="M100 12 161 38 171 94 142 150 100 181 58 150 29 94 39 38Z" />
          <path
            d="M39 38 70 58 100 51 130 58 161 38M29 94 59 106 80 141 100 151 120 141 141 106 171 94M58 150 80 141M120 141 142 150M100 151V181M100 12V51"
            opacity=".55"
          />
          <path d="M70 58 57 81 85 95 100 86 115 95 143 81 130 58M85 95 76 116 100 130 124 116 115 95" />
          <path stroke="#ffe052" strokeWidth="5" d="M46 72 78 88M122 88 154 72" />
          <path stroke="#ffe052" d="M85 111 100 101 115 111 100 119Z" />
        </svg>
      )}
      <div className="mask-controls">
        <a
          className="mask-title"
          aria-label={title}
          href={source}
          target="_blank"
          rel="nofollow noopener noreferrer"
        >
          {open ? title : "ENDMIN MASK"}
        </a>
        <button ref={toggle} type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Close viewer" : "View 3D model"}
        </button>
        <span className="mask-credit">
          by{" "}
          <a
            href="https://sketchfab.com/VuckyZ123"
            target="_blank"
            rel="nofollow noopener noreferrer"
          >
            VuckyZ
          </a>{" "}
          on{" "}
          <a href="https://sketchfab.com" target="_blank" rel="nofollow noopener noreferrer">
            Sketchfab
          </a>
        </span>
      </div>
    </section>
  );
}

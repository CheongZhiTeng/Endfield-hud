import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { benchmarkSample } from "../hud/fixture";
import cover from "./cover.svg";

import { useText } from "./locale";
import type { Item } from "./registry";
import "./panel.css";

function stamp(value: number) {
  return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
}

function Player({ inactive }: { inactive: boolean }) {
  const t = useText();
  const [notice, dismiss] = useState(() => {
    try {
      return !benchmarkSample && !localStorage.getItem("hud-storage-notice");
    } catch {
      return true;
    }
  });
  const picker = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [tracks, setTracks] = useState<File[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const current = tracks[index];
  const resume = useRef(false);
  useEffect(() => {
    const node = audio.current;
    if (!current || !node) return;
    const url = URL.createObjectURL(current);
    node.src = url;
    setPosition(0);
    setDuration(0);
    setError(false);
    if (resume.current)
      void node.play().catch(() => {
        if (node.src === url) setPlaying(false);
      });
    resume.current = false;
    return () => {
      node.pause();
      node.removeAttribute("src");
      node.load();
      URL.revokeObjectURL(url);
    };
  }, [current]);
  function next(offset: number, play = playing) {
    resume.current = play;
    setIndex((index + offset + tracks.length) % tracks.length);
  }
  function toggle() {
    const node = audio.current;
    if (!node) return;
    if (node.paused) {
      const src = node.src;
      void node.play().catch((err) => {
        if (node.src === src && err.name !== "AbortError") setError(true);
      });
    } else node.pause();
  }
  return (
    <div className="player" inert={inactive} data-playing={playing}>
      <input
        ref={picker}
        hidden
        type="file"
        aria-label={t("Local audio files")}
        accept="audio/*"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) {
            resume.current = false;
            setTracks(files);
            setIndex(0);
          }
          e.target.value = "";
        }}
      />
      {/* biome-ignore lint/a11y/useMediaCaption: Playback of the user’s own local files, without bundled media or transcripts. */}
      <audio
        ref={audio}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          if (index < tracks.length - 1) next(1, true);
        }}
        onError={() => {
          if (audio.current?.hasAttribute("src")) setError(true);
        }}
        onDurationChange={(e) =>
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
        }
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
      />
      <div className="album">
        <img src={cover} alt="" />
        {notice && !current && (
          <aside className="storage-notice">
            {t(
              "Only this browser stores your data. Export backups in Settings → Data before clearing site data.",
            )}
            <button
              className="notice-button"
              type="button"
              onClick={() => {
                dismiss(false);
                try {
                  localStorage.setItem("hud-storage-notice", "1");
                } catch {
                  /* Keep dismissal in memory. */
                }
              }}
            >
              {t("Got it")}
            </button>
          </aside>
        )}
        <div className="track">
          <small>
            <span className="meter" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            {playing ? t("Now playing") : t("Local audio")}
            {current && ` / ${index + 1} / ${tracks.length}`}
          </small>
          <strong title={current?.name}>
            {error
              ? t("Cannot play this file")
              : (current?.name.replace(/\.[^.]*$/, "") ?? t("Music player"))}
          </strong>
        </div>
      </div>
      {current && !error && (
        <div className="timeline">
          {stamp(position)}
          <input
            aria-label={t("Track position")}
            type="range"
            min={0}
            max={duration}
            disabled={!duration}
            step="0.1"
            value={Math.min(duration, position)}
            onChange={(e) => {
              if (audio.current) audio.current.currentTime = e.target.valueAsNumber;
              setPosition(e.target.valueAsNumber);
            }}
          />
          {stamp(duration)}
        </div>
      )}
      <div className="transport">
        {current && !error && (
          <>
            <button
              type="button"
              aria-label={t("Previous track")}
              disabled={tracks.length < 2}
              onClick={() => next(-1)}
            >
              <svg viewBox="0 0 32 32" aria-hidden="true">
                <path d="M6 5h4v22H6zM27 5v22L10 16Z" />
              </svg>
            </button>
            <button
              className="play"
              type="button"
              aria-label={t(playing ? "Pause" : "Play")}
              onClick={toggle}
            >
              <svg viewBox="0 0 32 32" aria-hidden="true">
                <path d={playing ? "M7 5h7v22H7zM18 5h7v22h-7Z" : "M8 4v24l20-12Z"} />
              </svg>
            </button>
            <button
              type="button"
              aria-label={t("Next track")}
              disabled={tracks.length < 2}
              onClick={() => next(1)}
            >
              <svg viewBox="0 0 32 32" aria-hidden="true">
                <path d="M22 5h4v22h-4zM5 5v22l17-11Z" />
              </svg>
            </button>
          </>
        )}
        <button
          className={current && !error ? "replace" : "load"}
          type="button"
          aria-label={t("Choose audio")}
          onClick={() => picker.current?.click()}
        >
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M2 6h10l4 4h12v3H6L2 24ZM7 15h24l-5 12H2Z" />
          </svg>
          {(!current || error) && t("Choose audio")}
        </button>
      </div>
    </div>
  );
}

const Workspace = lazy(() => import("../modules/Workspace"));
export function ConsolePanel({
  hidden,
  module,
  home,
  lock,
}: {
  hidden: boolean;
  module?: Item;
  home: () => void;
  lock: (b: boolean) => void;
}) {
  const t = useText();
  return (
    <section
      className="console"
      inert={hidden}
      data-obscured={hidden}
      aria-label={t("Central panel")}
    >
      <Player inactive={!!module} />
      {module && (
        <Suspense fallback={<div role="status">{t("Loading")}</div>}>
          <Workspace key={module.id} item={module} home={home} lock={lock} />
        </Suspense>
      )}
    </section>
  );
}

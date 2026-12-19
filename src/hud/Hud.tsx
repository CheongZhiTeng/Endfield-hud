import {
  type CSSProperties,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { nextIndex, reveal } from "../navigation/input";
import { fitStage, geometry, sample } from "../navigation/layout";
import { useScroll } from "../navigation/useScroll";
import { ConsolePanel } from "./ConsolePanel";
import { type Display, defaults as displayDefaults, displayStore, useObjectUrl } from "./display";
import { Glyph } from "./Glyph";
import { Instrument } from "./Instrument";
import { type MotionChoice, requestSensor, supported } from "./orientation";
import { type Corners, menuPosition, primaryCorners, project } from "./projection";
import {
  type Item,
  type ModuleId,
  openExternal,
  type Preferences,
  shortcuts,
  visibleModules,
} from "./registry";
import { Avatar, Settings } from "./Settings";
import { useCamera } from "./useCamera";
import "./hud.css";
import "./settings.css";
import "./motion.css";

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function watchMotion(callback: () => void) {
  reducedMotion.addEventListener("change", callback);
  return () => reducedMotion.removeEventListener("change", callback);
}
function dimensions() {
  const width = window.innerWidth,
    height = window.innerHeight;
  const rotated = width < height;
  const wide = rotated ? height : width;
  const short = rotated ? width : height;
  const compact = short < 620;
  // A tighter vertical crop keeps the same ten module slots on phones.
  const scale = Math.min(wide / 1536, short / 790);
  const fit = compact
    ? { scale, left: (wide - 1536 * scale) / 2, top: short / 2 - 570 * scale }
    : fitStage(wide, short);
  return {
    compact,
    rotated,
    scale: fit.scale,

    left: rotated ? width - fit.top : fit.left,
    top: rotated ? fit.left : fit.top,
  };
}
function shortcutStyles(corners: Corners) {
  const width = 195;
  const height = 122;
  const { x, y, transform } = project(corners, width, height);
  const [tl, tr, br, bl] = corners;
  const slope = (br[0] + bl[0] - tl[0] - tr[0]) / (br[1] + bl[1] - tl[1] - tr[1]);
  return {
    surface: { width, height, transform },
    caption: { left: x, top: y, "--slant": slope } as CSSProperties,
  };
}

interface TileProps {
  item: Item;
  corners?: Corners;
  position?: CSSProperties;
  selected: boolean;
  enabled?: boolean;
  tabIndex?: number;
  choose: (id: string) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
}
function Tile({
  item,
  corners,
  position,
  selected,
  enabled = true,
  tabIndex,
  choose,
  onKeyDown,
}: TileProps) {
  const shortcut = corners && shortcutStyles(corners);
  return (
    <div className={`tile-group ${shortcut ? "primary" : "secondary"}`} style={position}>
      <button
        type="button"
        className="surface"
        data-id={item.id}
        aria-label={item.label}
        aria-pressed={selected}
        title={shortcut ? undefined : "Module preview"}
        disabled={!enabled}
        tabIndex={tabIndex}
        onKeyDown={onKeyDown}
        onClick={() => choose(item.id)}
        style={shortcut?.surface}
      >
        {quickActions.some((action) => action.id === item.id) && (
          <span aria-hidden="true" className="pin" />
        )}
      </button>
      <span aria-hidden="true" className="caption" style={shortcut?.caption}>
        <Glyph name={item.icon} />
        <span className="tile-label">{item.label}</span>
      </span>
    </div>
  );
}

const quickActions = [
  { id: "002", label: "Planner", icon: "planner" },
  { id: "050", label: "Reports", icon: "reports" },
] as const satisfies readonly (Item & { id: ModuleId })[];

function bearing(stage: HTMLElement | undefined | null, angle: number) {
  if (!stage) return;
  const current = Number.parseFloat(stage.style.getPropertyValue("--bearing")) || 0;
  stage.style.setProperty("--bearing", `${angle + 360 * Math.round((current - angle) / 360)}deg`);
}
function Menu({
  items,
  compact,
  rotated,
  reduced,
  selected,
  choose,
}: {
  items: Item[];
  compact: boolean;
  rotated: boolean;
  reduced: boolean;
  selected: string;
  choose: (id: string) => void;
}) {
  const pitch = 108;
  const viewportHeight = 578;
  const viewport = pitch * 5;
  const layout = geometry(items.length, {
    step: pitch,
    viewport,
    scale: 1,
    depths: [0, 0, 0, 0, 0, 0, 0, 0],
  });
  const { hidden } = layout;
  const { position, motion, handlers, jump } = useScroll(hidden, viewportHeight, reduced, rotated);
  const tiles = sample(items, layout, position);
  const activeRow = Math.floor(items.findIndex((item) => item.id === selected) / 2);
  const indicator =
    activeRow < 0
      ? undefined
      : Math.max(-28, Math.min(28, (activeRow - ((1 - position) * hidden) / pitch - 2) * 12));
  const menuRef = handlers.ref;
  useLayoutEffect(() => {
    if (indicator !== undefined)
      bearing(menuRef.current?.closest<HTMLElement>(".stage"), indicator);
  }, [indicator, menuRef]);
  const active =
    tiles.find((t) => t.visible && t.entry.id === selected) ?? tiles.find((t) => t.visible);
  const [focus, setFocus] = useState<string>();
  useLayoutEffect(() => {
    if (!focus) return;
    handlers.ref.current
      ?.querySelector<HTMLButtonElement>(`[data-id="${focus}"]`)
      ?.focus({ preventScroll: true });
    setFocus(undefined);
  }, [focus, handlers.ref]);
  function focusModule(index: number) {
    jump(reveal(index, (1 - motion.target) * hidden, pitch, viewport));
    setFocus(items[index]?.id);
  }
  function navigate(e: KeyboardEvent, index: number) {
    const next = nextIndex(e.key, index, items.length);
    if (next === undefined) return;
    e.preventDefault();
    focusModule(next);
  }
  return (
    <>
      <nav aria-label="Module shortcuts" className="quick-actions">
        {quickActions.map(({ id, label, icon }) => {
          const index = items.findIndex((item) => item.id === id);
          return (
            <button
              key={id}
              type="button"
              className={icon}
              disabled={index < 0}
              title={index < 0 ? "Enable this module in Settings" : items[index]?.label}
              onClick={() => {
                choose(id);
                focusModule(index);
              }}
            >
              <span>
                <Glyph name={icon} />
                {label}
              </span>
            </button>
          );
        })}
      </nav>
      <nav aria-label="Modules" className="modules">
        <div
          className="viewport"
          style={{ height: viewportHeight }}
          data-fade-top={hidden > 0 && position < 1}
          data-fade-bottom={hidden > 0 && position > 0}
          {...handlers}
        >
          {items.length === 0 && <p className="empty-menu">Enable modules in Settings</p>}
          {tiles.map(({ entry, index, column, y, visible }) => {
            const item = items[index];
            if (!item) return null;
            return (
              <Tile
                key={entry.id}
                item={item}
                position={
                  {
                    ...menuPosition(y / pitch - 0.5, column, compact),
                    "--row": Math.floor(index / 2),
                  } as CSSProperties
                }
                selected={selected === entry.id}
                enabled={visible}
                tabIndex={entry === active?.entry ? 0 : -1}
                choose={choose}
                onKeyDown={(event) => navigate(event, index)}
              />
            );
          })}
        </div>
      </nav>
    </>
  );
}

const timeZone = "Asia/Kuala_Lumpur";
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  hour: "2-digit",
  minute: "2-digit",
});
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  day: "2-digit",
  month: "short",
  weekday: "short",
  year: "numeric",
});
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time className="clock" dateTime={now.toISOString()}>
      <small>
        Kuala Lumpur <b>UTC+8</b>
      </small>
      <strong>{timeFormat.format(now)}</strong>
      <em>{String(now.getUTCSeconds()).padStart(2, "0")}</em>
      <span>{dayFormat.format(now)}</span>
    </time>
  );
}

export function Hud({ defaults }: { defaults: Preferences }) {
  const [loaded, setLoaded] = useState<Display>();
  useEffect(() => {
    const fallback = () => setLoaded({ ...displayDefaults, reduceMotion: defaults.reduceMotion });
    const timer = setTimeout(fallback, 500);
    displayStore()
      .then((value) => setLoaded((current) => current ?? value), fallback)
      .finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
  }, [defaults]);
  return loaded ? <Dashboard defaults={defaults} loaded={loaded} /> : null;
}

function Dashboard({ defaults, loaded }: { defaults: Preferences; loaded: Display }) {
  const [display, setDisplay] = useState(loaded);
  const [preview, setPreview] = useState<Display>();
  const appearance = preview ?? display;
  const wallpaper = useObjectUrl(appearance.wallpaper);
  const [hidden, setHidden] = useState(document.hidden);
  const [intro, setIntro] = useState(loaded.opening);
  const [pulse, setPulse] = useState(0);
  const [settings, apply] = useState(defaults);
  const [editing, edit] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const items = visibleModules(settings.modules);
  function applySettings(next: typeof settings, appearance: Display) {
    setDisplay(appearance);
    if (next.modules.some((entry) => entry.id === selected && !entry.enabled)) choose("hub");
    apply(next);
  }
  function launch(id: string) {
    choose(id);
    setPulse((p) => p + 1);
    openExternal(settings.links[id]);
  }

  const [{ scale, top, left, compact, rotated }, resize] = useState(dimensions);
  const [selected, choose] = useState("hub");
  const stage = useRef<HTMLDivElement>(null);
  const reduced =
    useSyncExternalStore(watchMotion, () => reducedMotion.matches) ||
    appearance.reduceMotion ||
    !appearance.animation;
  const module = items.find((item) => item.id === selected);
  const [calibration, calibrate] = useState(0);
  const [asking, setAsking] = useState(false);
  const prompt =
    !reduced &&
    !editing &&
    !module &&
    navigator.maxTouchPoints > 0 &&
    display.sensor === "ask" &&
    supported();
  const remember = useCallback(
    (sensor: MotionChoice) => {
      const next = { ...display, sensor };
      setDisplay(next);
      void displayStore(next).catch(() => {
        /* session-only when storage is blocked */
      });
    },
    [display],
  );
  const fallback = useCallback(() => remember("touch"), [remember]);
  useCamera(stage, reduced || hidden, editing, appearance, rotated, compact, calibration, fallback);
  useEffect(() => {
    if (reduced) setIntro(false);
    const end = setTimeout(() => setIntro(false), 850);
    return () => clearTimeout(end);
  }, [reduced]);
  const home = useCallback(() => {
    choose("hub");
    stage.current
      ?.querySelector<HTMLButtonElement>(".primary button")
      ?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    function visibility() {
      setHidden(document.hidden);
    }
    function onEscape(e: globalThis.KeyboardEvent) {
      if (!editing && module && e.key === "Escape") home();
    }
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("keydown", onEscape);
    };
  }, [editing, module, home]);
  const shortcutIndex = shortcuts.findIndex((item) => item.id === selected);
  useLayoutEffect(() => {
    if (!module) bearing(stage.current, shortcutIndex < 0 ? -132 : -158 - shortcutIndex * 15);
  }, [module, shortcutIndex]);
  useEffect(() => {
    function update() {
      resize(dimensions());
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return (
    <main
      className={compact ? "hud compact" : "hud"}
      data-rotated={rotated}
      aria-label="Endfield Private"
      data-reduced={reduced}
      data-intro={intro && !reduced}
      data-ambient={appearance.ambient && !reduced && !hidden}
      data-hidden={hidden}
      data-reflections={appearance.reflections && !reduced}
      data-editing={editing}
      onPointerDownCapture={() => setIntro(false)}
      onKeyDownCapture={() => setIntro(false)}
      onWheelCapture={() => setIntro(false)}
      style={
        {
          "--panel-x": `${left + (rotated ? -(compact ? 488 : 502) : 780) * scale}px`,
          "--panel-y": `${top + (rotated ? 780 : compact ? 488 : 502) * scale}px`,
          "--panel-scale": scale,
          "--panel-turn": rotated ? "90deg" : "0deg",
          "--intensity": appearance.animation / 100,
          "--brightness": appearance.brightness / 100,
          "--blur": `${appearance.blur}px`,
        } as CSSProperties
      }
    >
      <div
        className="wallpaper"
        data-custom={!!wallpaper}
        aria-hidden="true"
        style={wallpaper ? { backgroundImage: `url(${wallpaper})` } : undefined}
      />
      <div
        className="scene"
        style={
          {
            left,
            top,

            transform: `rotate(${rotated ? 90 : 0}deg) scale(${scale})`,
          } as CSSProperties
        }
      >
        <div className="stage" ref={stage}>
          <Instrument />
          <ConsolePanel module={module} home={home} reduced={reduced} hidden={prompt || editing} />
          {prompt && (
            <section aria-label="Motion controls" className="console motion-prompt">
              <Glyph name="display" />
              <h2>Tilt to explore</h2>
              <p>Use device motion to shift the HUD. You can change this in Display.</p>
              <button
                type="button"
                disabled={asking}
                className="load"
                onClick={async () => {
                  setAsking(true);
                  remember(await requestSensor());
                  setAsking(false);
                }}
              >
                Enable motion
              </button>
              <button type="button" disabled={asking} className="manual" onClick={fallback}>
                Use touch
              </button>
            </section>
          )}
          <Clock />
          <svg className="leads" viewBox="200 290 280 480" fill="none" aria-hidden="true">
            {pulse > 0 && shortcutIndex >= 0 && (
              <path
                key={pulse}
                className="pulse"
                stroke="var(--accent)"
                strokeWidth="4"
                pathLength="1"
                d={
                  [
                    "M309 314L395 350L416 353",
                    "M253 451L341 481L364 481",
                    "M226 607L326 594L364 597",
                    "M261 732L352 747L414 747",
                  ][shortcutIndex]
                }
              />
            )}
            <g className="wires" stroke="#e3e5eb" strokeWidth="1.4" opacity=".78" fill="none">
              {[-6, -2, 2, 6].map((y) => (
                <path
                  key={y}
                  transform={`translate(0 ${y})`}
                  d="M309 314L395 350L416 353M253 451L341 481L364 481M226 607L326 594L364 597M261 732L352 747L414 747"
                />
              ))}
            </g>
          </svg>
          <svg className="traces" viewBox="0 0 1536 1152" fill="none" aria-hidden="true">
            <g stroke="#d8d8cb" opacity=".43">
              <ellipse cx="780" cy="555" rx="792" ry="598" transform="rotate(-3 780 555)" />
              <path d="M232 177L338 139M1064 245L1149 335M101 932L220 1003" />
            </g>
            <g stroke="#f8df4e" strokeWidth="2">
              <circle cx="338" cy="139" r="5" />
              <circle cx="220" cy="1003" r="6" />
            </g>
          </svg>
          <div className="utilities">
            {(["settings", "mail"] as const).map((icon) => (
              <button
                key={icon}
                ref={icon === "settings" ? settingsButton : undefined}
                className="utility"
                type="button"
                aria-label={icon === "mail" ? "Gmail" : "Settings"}
                aria-pressed={icon === "settings" ? editing : selected === icon}
                aria-haspopup={icon === "settings" ? "dialog" : undefined}
                onClick={() => (icon === "settings" ? edit(true) : launch(icon))}
              >
                <Glyph name={icon} />
              </button>
            ))}
          </div>

          <nav aria-label="Shortcuts">
            {shortcuts.map((item, index) => {
              const corners = primaryCorners[index];
              return (
                corners && (
                  <Tile
                    key={item.id}
                    item={item}
                    corners={corners}
                    position={{ "--row": index } as CSSProperties}
                    selected={selected === item.id}
                    choose={launch}
                  />
                )
              );
            })}
          </nav>
          <div className="wordmark" aria-hidden="true">
            ENDFIELD<small>HUD</small>
          </div>
          <div className="profile">
            <Avatar image={settings.avatar} />
            <strong title={settings.name}>{settings.name}</strong>
            <svg aria-hidden="true" className="profile-mark" viewBox="0 0 52 52">
              <path fill="#080f14" d="M2 14L26 0L50 14V39L26 52L2 39Z" />
              <path
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
                d="M13 36V16L22 21V41M23 13L31 18V36M32 10L40 15V31"
              />
            </svg>
          </div>
          <Menu
            key={items.map((item) => item.id).join(",")}
            items={items}
            compact={compact}
            rotated={rotated}
            reduced={reduced}
            selected={selected}
            choose={choose}
          />
        </div>
      </div>
      {editing && (
        <Settings
          calibrate={() => calibrate((v) => v + 1)}
          display={display}
          preview={setPreview}
          value={settings}
          onApply={applySettings}
          onClose={() => {
            setPreview(undefined);
            edit(false);
            settingsButton.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </main>
  );
}

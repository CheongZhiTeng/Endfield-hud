import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { cameraRotation, cameraTiming } from "../navigation/camera";
import { nextIndex, reveal } from "../navigation/input";
import { fitStage, geometry, sample } from "../navigation/layout";
import { useScroll } from "../navigation/useScroll";
import { Glyph } from "./Glyph";
import { Instrument } from "./Instrument";
import { type Corners, menuCorners, primaryCorners, project } from "./projection";
import { type Item, openExternal, type Preferences, shortcuts, visibleModules } from "./registry";
import { Avatar, Settings } from "./Settings";
import "./hud.css";
import "./settings.css";

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function watchMotion(callback: () => void) {
  reducedMotion.addEventListener("change", callback);
  return () => reducedMotion.removeEventListener("change", callback);
}
function dimensions() {
  const width = window.innerWidth,
    height = window.innerHeight;
  if (width / height < 1.15) {
    const scale = Math.min(width / 430, 1.65);
    return {
      mobile: true,
      scale,
      left: (width - 430 * scale) / 2,
      top: Math.max(0, (height - 905 * scale) / 2),
    };
  }
  return { mobile: false, ...fitStage(width, height) };
}
function rectangle(x: number, y: number, w: number, h: number): Corners {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}
interface TileProps {
  item: Item;
  corners: Corners;
  primary?: boolean;
  mobile: boolean;
  selected: boolean;
  enabled?: boolean;
  tabIndex?: number;
  choose: (id: string) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
}
function Tile({
  item,
  corners,
  primary,
  mobile,
  selected,
  enabled = true,
  tabIndex,
  choose,
  onKeyDown,
}: TileProps) {
  const width = mobile ? (primary ? 96 : 182) : primary ? 195 : 112;
  const height = mobile ? 72 : primary ? 122 : 98;
  const { x, y, transform } = project(corners, width, height);
  const [tl, tr, br, bl] = corners;
  // Follow the slant of the surface without shearing the contents.
  const slope = (br[0] + bl[0] - tl[0] - tr[0]) / (br[1] + bl[1] - tl[1] - tr[1]);
  const alignment = { left: x, top: y, "--slant": slope } as CSSProperties;
  return (
    <div className={`tile-group ${primary ? "primary" : "secondary"}`}>
      <button
        type="button"
        className="surface"
        data-id={item.id}
        aria-label={item.label}
        aria-pressed={selected}
        title={primary ? undefined : "Module preview"}
        disabled={!enabled}
        tabIndex={tabIndex}
        onKeyDown={onKeyDown}
        onClick={() => choose(item.id)}
        style={{ width, height, transform }}
      />
      <span aria-hidden="true" className="caption" style={alignment}>
        <Glyph name={item.icon} />
        <span className="tile-label">{item.label}</span>
      </span>
    </div>
  );
}

function Menu({
  items,
  mobile,
  reduced,
  selected,
  choose,
}: {
  items: Item[];
  mobile: boolean;
  reduced: boolean;
  selected: string;
  choose: (id: string) => void;
}) {
  const pitch = mobile ? 80 : 108;
  const viewport = pitch * (mobile ? 3 : 5);
  const layout = geometry(items.length, {
    step: pitch,
    viewport,
    scale: 1,
    depths: [0, 0, 0, 0, 0, 0, 0, 0],
  });
  const { hidden } = layout;
  const { position, motion, scroll, handlers, jump } = useScroll(
    hidden,
    mobile ? viewport : 628,
    reduced,
  );
  const tiles = sample(items, layout, position);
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
  function navigate(e: KeyboardEvent, index: number) {
    const next = nextIndex(e.key, index, items.length);
    if (next === undefined) return;
    e.preventDefault();
    jump(reveal(next, (1 - motion.target) * hidden, pitch, viewport));
    setFocus(items[next]?.id);
  }
  return (
    <nav aria-label="Modules" className="modules">
      {([-1, 1] as const).map((direction) => (
        <button
          type="button"
          key={direction}
          className={direction < 0 ? "step up" : "step down"}
          aria-label={direction < 0 ? "Scroll up" : "Scroll down"}
          disabled={!hidden || !motion.canScroll(direction)}
          onClick={() => scroll(pitch * direction)}
        >
          <span className="chevron" />
        </button>
      ))}
      <div className="viewport" {...handlers}>
        {items.length === 0 && <p className="empty-menu">Enable modules in Settings</p>}
        {tiles.map(({ entry, index, column, y, visible }) => {
          const item = items[index];
          if (!item) return null;
          const corners = mobile
            ? rectangle(4 + column * 192, y - 36, 182, 72)
            : menuCorners(y / pitch - 0.5, column);
          return (
            <Tile
              key={entry.id}
              item={item}
              corners={corners}
              mobile={mobile}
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
      <strong>{timeFormat.format(now)}</strong>
      <span>{dayFormat.format(now)}</span>
    </time>
  );
}

export function Hud({ defaults }: { defaults: Preferences }) {
  const [settings, apply] = useState(defaults);
  const [editing, edit] = useState(false);
  const items = visibleModules(settings.modules);
  function applySettings(next: typeof settings) {
    if (next.modules.some((entry) => entry.id === selected && !entry.enabled)) choose("repos");
    apply(next);
  }
  function launch(id: string) {
    choose(id);
    openExternal(settings.links[id]);
  }

  const [{ scale, top, left, mobile }, resize] = useState(dimensions);
  const [selected, choose] = useState("repos");
  const stage = useRef<HTMLDivElement>(null);
  const reduced =
    useSyncExternalStore(watchMotion, () => reducedMotion.matches) || settings.reduceMotion;
  useEffect(() => {
    function update() {
      resize(dimensions());
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  function tilt(x = 0, y = 0) {
    if (stage.current) stage.current.style.rotate = cameraRotation(y * -2, x * 3);
  }
  useEffect(() => {
    if ((reduced || mobile) && stage.current) stage.current.style.rotate = "none";
  }, [reduced, mobile]);
  return (
    <main
      className={mobile ? "hud compact" : "hud"}
      aria-label="Endfield Private"
      data-reduced={reduced}
      style={{ height: mobile ? `max(100dvh, ${scale * 905}px)` : "100dvh" }}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || mobile || reduced || editing || event.buttons) return;
        tilt(event.clientX / window.innerWidth - 0.5, event.clientY / window.innerHeight - 0.5);
      }}
      onPointerLeave={() => tilt()}
    >
      <div className="scene" style={{ left, top, transform: `scale(${scale})` }}>
        <div
          className="stage"
          ref={stage}
          style={{ transition: reduced ? "none" : `rotate 160ms ${cameraTiming}` }}
        >
          <Instrument />
          {!mobile && (
            <svg className="traces" viewBox="0 0 1536 1152" fill="none" aria-hidden="true">
              <defs>
                <pattern
                  id="stripe"
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <path stroke="#faf9ec" strokeWidth="2.5" d="M0 0V5" />
                </pattern>
              </defs>
              <g stroke="url(#stripe)" strokeWidth="12">
                <path d="M345 331L426 371M291 471L380 490M233 605L364 609M300 752L399 747" />
              </g>
              <g stroke="#d8d8cb" opacity=".43">
                <ellipse cx="795" cy="570" rx="727" ry="655" transform="rotate(-3 795 570)" />
                <path d="M275 174L334 120M1062 249L1149 335M139 963L252 997" />
              </g>
              <g stroke="#f8df4e" strokeWidth="2">
                <circle cx="334" cy="120" r="5" />
                <circle cx="252" cy="997" r="6" />
              </g>
            </svg>
          )}
          <div className="utilities">
            {(["settings", "mail"] as const).map((icon) => (
              <button
                key={icon}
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
          <Clock />
          <nav aria-label="Shortcuts">
            {shortcuts.map((item, index) => {
              const corners = mobile
                ? rectangle(16 + index * 101, 486, 96, 72)
                : primaryCorners[index];
              return (
                corners && (
                  <Tile
                    primary
                    key={item.id}
                    item={item}
                    corners={corners}
                    mobile={mobile}
                    selected={selected === item.id}
                    choose={launch}
                  />
                )
              );
            })}
          </nav>
          <div className="profile">
            <Avatar image={settings.avatar} />
            <strong title={settings.name}>{settings.name}</strong>
          </div>
          <Menu
            key={String(mobile) + items.map((item) => item.id).join(",")}
            items={items}
            mobile={mobile}
            reduced={reduced}
            selected={selected}
            choose={choose}
          />
        </div>
      </div>
      {editing && <Settings value={settings} onApply={applySettings} onClose={() => edit(false)} />}
    </main>
  );
}

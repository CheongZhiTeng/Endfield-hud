import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type LinkId, services } from "../modules/model";
import { Tools, useRuntime, useTools } from "../modules/runtime";
import { nextIndex, reveal } from "../navigation/input";
import { fitStage } from "../navigation/layout";
import { useScroll } from "../navigation/useScroll";
import { Clock } from "./Clock";
import { ConsolePanel } from "./ConsolePanel";
import { type Display, defaults as displayDefaults, useObjectUrl } from "./display";
import { frames } from "./frames";
import { Glyph } from "./Glyph";
import { Instrument } from "./Instrument";
import { Locale, translate, useText } from "./locale";
import { type MotionChoice, requestSensor, supported } from "./orientation";
import { loadConfig, rememberSensor, saveConfig } from "./preferences";
import { type Corners, menuRowPosition, primaryCorners, project } from "./projection";
import { sharedDial } from "./quality";
import {
  type Item,
  type ModuleId,
  openExternal,
  type Preferences,
  shortcuts,
  visibleModules,
} from "./registry";
import { Avatar, Settings } from "./Settings";
import { clickTone } from "./sound";
import { useCamera } from "./useCamera";
import "./hud.css";
import "./settings.css";
import "./motion.css";
import "../modules/tools.css";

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
  choose: (id: string) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
}
function Tile({ item, corners, position, selected, choose, onKeyDown }: TileProps) {
  const badge = useTools().badges[item.id];
  const shortcut = corners && shortcutStyles(corners);
  return (
    <div className={`tile-group ${shortcut ? "primary" : "secondary"}`} style={position}>
      <button
        type="button"
        className="surface"
        data-id={item.id}
        aria-label={item.label}
        aria-pressed={selected}
        title={shortcut ? undefined : item.label}
        onKeyDown={onKeyDown}
        onClick={() => choose(item.id)}
        style={shortcut?.surface}
      >
        {badge || item.kind === "link" ? (
          <span aria-hidden="true" className={badge ? "counter" : "external"}>
            {badge || "↗"}
          </span>
        ) : (
          quickActions.some((action) => action.id === item.id) && (
            <span aria-hidden="true" className="pin" />
          )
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
  const marker = stage?.querySelector<SVGElement>(".bearing");
  if (!marker) return;
  const current = frames.state.bearing;
  frames.state.bearing = angle + 360 * Math.round((current - angle) / 360);
  marker.style.setProperty("--bearing", `${frames.state.bearing}deg`);
}
// Both cards follow the same curve. Move their common layer and keep the
// controls mounted while scrolling, including focus and pressed state.
const MenuPair = memo(function MenuPair({
  items,
  index,
  selected,
  choose,
  navigate,
}: {
  items: Item[];
  index: number;
  selected: string;
  choose: TileProps["choose"];
  navigate: (event: KeyboardEvent, index: number) => void;
}) {
  return (
    <>
      {items.slice(index, index + 2).map((item, column) => (
        <Tile
          key={item.id}
          item={item}
          position={{ left: column === 0 ? -65 : 65 }}
          selected={selected === item.id}
          choose={choose}
          onKeyDown={(event) => navigate(event, index + column)}
        />
      ))}
    </>
  );
});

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
  const t = useText();
  const pitch = 108;
  const viewportHeight = 578;
  const visibleRows = 5;
  const viewport = pitch * visibleRows;
  const hidden = Math.max(0, Math.ceil(items.length / 2) * pitch - viewport);
  const { motion, handlers, jump, paint } = useScroll(hidden, viewportHeight, reduced, rotated);
  const activeRow = Math.floor(items.findIndex((item) => item.id === selected) / 2);
  const menuRef = handlers.ref;

  // Keep all module rows mounted. A fast swipe can cross the entire overscan
  // window before React commits, so project geometry and hit targets together.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rows = Array.from(menu.querySelectorAll<HTMLElement>(".menu-row"), (node) => ({
      node,
      index: Number(node.dataset.row),
      buttons: Array.from(node.querySelectorAll("button")),
    }));
    const stage = menu.closest<HTMLElement>(".stage");
    let previousFirst = Number.NaN;
    const project = (value: number) => {
      const offset = ((1 - value) * hidden) / pitch;
      const first = Math.ceil(offset - 0.5);
      const end = first + visibleRows;
      const tabRow = activeRow >= first && activeRow < end ? activeRow : Math.max(0, first);
      for (const { node, index, buttons } of rows) {
        if (first !== previousFirst) {
          // Keep one extra row at each edge for partial cards and shadows.
          const outside = index < first - 1 || index > end;
          if (node.hidden !== outside) node.hidden = outside;
          const disabled = index < first || index >= end;
          for (const button of buttons) {
            const tabStop =
              index === tabRow &&
              (tabRow === activeRow ? button.dataset.id === selected : button === buttons[0]);
            const tabIndex = tabStop ? 0 : -1;
            if (button.disabled !== disabled) button.disabled = disabled;
            if (button.tabIndex !== tabIndex) button.tabIndex = tabIndex;
          }
        }
        if (!node.hidden) node.style.transform = menuRowPosition(index - offset, compact);
      }
      previousFirst = first;
      const top = String(hidden > 0 && value < 1),
        bottom = String(hidden > 0 && value > 0);
      if (menu.dataset.fadeTop !== top) menu.dataset.fadeTop = top;
      if (menu.dataset.fadeBottom !== bottom) menu.dataset.fadeBottom = bottom;
      if (activeRow >= 0)
        bearing(stage, Math.max(-28, Math.min(28, (activeRow - offset - 2) * 12)));
    };
    paint.current = project;
    project(motion.position);
    return () => {
      paint.current = null;
    };
  }, [menuRef, activeRow, selected, hidden, compact, paint, motion]);
  const [focus, setFocus] = useState<string>();
  useLayoutEffect(() => {
    if (!focus) return;
    handlers.ref.current
      ?.querySelector<HTMLButtonElement>(`[data-id="${focus}"]`)
      ?.focus({ preventScroll: true });
    setFocus(undefined);
  }, [focus, handlers.ref]);
  const focusModule = useCallback(
    (index: number) => {
      jump(reveal(index, (1 - motion.target) * hidden, pitch, viewport));
      setFocus(items[index]?.id);
    },
    [jump, motion, hidden, items, viewport],
  );
  const navigate = useCallback(
    (e: KeyboardEvent, index: number) => {
      const next = nextIndex(e.key, index, items.length);
      if (next === undefined) return;
      e.preventDefault();
      focusModule(next);
    },
    [focusModule, items.length],
  );
  return (
    <>
      <nav aria-label={t("Module shortcuts")} className="quick-actions">
        {quickActions.map(({ id, label, icon }) => {
          const index = items.findIndex((item) => item.id === id);
          return (
            <button
              key={id}
              type="button"
              className={icon}
              aria-pressed={selected === id}
              disabled={index < 0}
              title={index < 0 ? t("Enable this module in Settings") : items[index]?.label}
              onClick={() => {
                choose(id);
                focusModule(index);
              }}
            >
              <span>
                <Glyph name={icon} />
                {t(label)}
              </span>
            </button>
          );
        })}
      </nav>
      <nav aria-label={t("Modules")} className="modules">
        <div className="viewport" style={{ height: viewportHeight }} {...handlers}>
          {items.length === 0 && <p className="empty-menu">{t("Enable modules in Settings")}</p>}
          {items.map(
            (entry, index) =>
              index % 2 === 0 && (
                <div
                  className="menu-row"
                  data-row={index / 2}
                  key={entry.id}
                  style={
                    {
                      "--row": index / 2,
                    } as CSSProperties
                  }
                >
                  <MenuPair
                    items={items}
                    index={index}
                    selected={selected}
                    choose={choose}
                    navigate={navigate}
                  />
                </div>
              ),
          )}
        </div>
      </nav>
    </>
  );
}

export function Hud({ defaults }: { defaults: Preferences }) {
  const fixture =
    window.parent !== window && new URLSearchParams(location.search).get("benchmark") === "sample";
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof loadConfig>>>();
  useEffect(() => {
    if (fixture) return;
    let active = true;
    const fallback = () => {
      if (active)
        setLoaded((v) => v ?? { profile: defaults, display: displayDefaults, warning: true });
    };
    const timer = setTimeout(fallback, 4000);
    loadConfig(defaults)
      .then((v) => {
        if (active) setLoaded((prev) => prev ?? v);
      }, fallback)
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [defaults, fixture]);
  if (fixture)
    return (
      <Dashboard
        base={defaults}
        defaults={defaults}
        warning={false}
        loaded={{ ...displayDefaults, quality: "high", sensor: "touch" }}
      />
    );
  return loaded ? (
    <Dashboard
      base={defaults}
      warning={loaded.warning}
      defaults={loaded.profile}
      loaded={loaded.display}
    />
  ) : null;
}
function Dashboard({
  base,
  warning,
  defaults,
  loaded,
}: {
  base: Preferences;
  warning: boolean;
  defaults: Preferences;
  loaded: Display;
}) {
  const [draft, setDraft] = useState<Preferences>();
  const [display, setDisplay] = useState(loaded);
  const [preview, setPreview] = useState<Display>();
  const appearance = preview ?? display;
  const rgb = Number.parseInt(appearance.accent.slice(1), 16);
  const light = (rgb >> 16) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114 > 139000;
  const wallpaper = useObjectUrl(appearance.wallpaper);
  const [hidden, setHidden] = useState(document.hidden);
  const [intro, setIntro] = useState(loaded.opening);
  const [pulse, setPulse] = useState(0);
  const [settings, apply] = useState(defaults);
  const [editing, edit] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const view = draft ?? settings;
  const [expanded, lock] = useState(false);
  const tools = useRuntime(view.zone, appearance.sound ? appearance.volume : 0);
  const { beforeLeave } = tools;
  const navigate = useCallback(
    (next: () => void) => {
      if (beforeLeave.current)
        void beforeLeave.current().then((allowed) => {
          if (allowed) next();
        });
      else next();
    },
    [beforeLeave],
  );
  function activate(id: string) {
    navigate(() => {
      const item = items.find((m) => m.id === id);
      if (item?.kind === "link") {
        const key = id as LinkId;
        const url = tools.data.links[key] ?? services[key];
        if (url && tools.status !== "Loading") openExternal(url);
      }
      choose(id);
    });
  }
  const t = translate(view.locale);
  const items = useMemo(
    () =>
      visibleModules(view.modules).map((item) => ({
        ...item,
        label: translate(view.locale)(item.label),
      })),
    [view.modules, view.locale],
  );
  useEffect(() => {
    document.documentElement.lang = view.locale;
  }, [view.locale]);
  function applySettings(next: typeof settings, appearance: Display) {
    setDisplay(appearance);
    if (next.modules.some((entry) => entry.id === selected && !entry.enabled)) choose("hub");
    apply(next);
  }
  const [setup, setSetup] = useState(false);
  const [repoError, repoFail] = useState(false);
  function launch(id: string) {
    navigate(() => {
      choose(id);
      setPulse((p) => p + 1);
      if (id === "repos" && !settings.links.repos) {
        setSetup(true);
        return;
      }
      openExternal(settings.links[id]);
    });
  }

  const [frame, resize] = useState(dimensions);
  const { compact, rotated } = frame;
  const width = window.innerWidth,
    height = window.innerHeight;
  const scale = Math.min(
    (frame.scale * appearance.zoom) / 100,
    Math.max(width, height) / 1480,
    Math.min(width, height) / (compact ? 790 : 866),
  );
  const left = width / 2 + ((frame.left - width / 2) * scale) / frame.scale;
  const top = height / 2 + ((frame.top - height / 2) * scale) / frame.scale;
  const [selected, choose] = useState("hub");
  const stage = useRef<HTMLDivElement>(null);
  const reduced =
    useSyncExternalStore(watchMotion, () => reducedMotion.matches) ||
    appearance.reduceMotion ||
    !appearance.animation;
  const setupRepo = setup && selected === "repos" && !settings.links.repos && !editing;
  const module = items.find((item) => item.id === selected);
  const [calibration, calibrate] = useState(0);
  const [asking, setAsking] = useState(false);
  const prompt =
    !reduced &&
    !setupRepo &&
    !editing &&
    !module &&
    navigator.maxTouchPoints > 0 &&
    display.sensor === "ask" &&
    supported();
  const remember = useCallback(
    (sensor: MotionChoice) => {
      const next = { ...display, sensor };
      setDisplay(next);
      void rememberSensor(sensor).catch(() => {
        /* session-only when storage is blocked */
      });
    },
    [display],
  );
  const fallback = useCallback(() => remember("touch"), [remember]);
  useCamera(
    stage,
    reduced || hidden,
    editing || expanded || setupRepo,
    appearance,
    rotated,
    compact,
    calibration,
    fallback,
  );
  useEffect(() => {
    if (reduced) setIntro(false);
    const end = setTimeout(() => setIntro(false), 850);
    return () => clearTimeout(end);
  }, [reduced]);
  const home = useCallback(
    () =>
      navigate(() => {
        choose("hub");
        stage.current
          ?.querySelector<HTMLButtonElement>(".primary button")
          ?.focus({ preventScroll: true });
      }),
    [navigate],
  );
  useEffect(() => {
    function visibility() {
      setHidden(document.hidden);
    }
    function onEscape(e: globalThis.KeyboardEvent) {
      if (!expanded && !editing && (module || setupRepo) && e.key === "Escape") home();
    }
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("keydown", onEscape);
    };
  }, [expanded, editing, module, home, setupRepo]);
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
    <Tools.Provider value={tools}>
      <Locale.Provider value={view.locale}>
        <main
          onClickCapture={(e) => {
            if (appearance.sound && (e.target as Element).closest("button"))
              clickTone(appearance.volume);
          }}
          className={compact ? "hud compact" : "hud"}
          data-rotated={rotated}
          aria-label="Endfield HUD"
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
              "--accent": appearance.accent,
              "--ink": light ? "#101217" : "white",
              "--highlight": light
                ? appearance.accent
                : "color-mix(in srgb,var(--accent) 42%,white)",
              "--tile-opacity": appearance.opacity / 100,
              "--card": view.card,
              "--trim": view.trim,
              "--label-scale": ((appearance.zoom / 100) * frame.scale) / scale,
              "--panel-x": `${left + (rotated ? -(compact ? 488 : 502) : 780) * scale}px`,
              "--panel-y": `${top + (rotated ? 780 : compact ? 488 : 502) * scale}px`,
              "--panel-scale": scale,
              "--hit": `${Math.ceil(44 / scale)}px`,
              "--panel-turn": rotated ? "90deg" : "0deg",
              "--intensity": appearance.animation / 100,
              "--brightness": appearance.brightness / 100,
              "--blur": `${appearance.blur}px`,
            } as CSSProperties
          }
        >
          <div className="wallpaper-pan" data-local={!!wallpaper}>
            <div
              className="wallpaper"
              data-custom={!!wallpaper}
              aria-hidden="true"
              style={
                wallpaper
                  ? {
                      backgroundPosition: `${appearance.positionX}% ${appearance.positionY}%`,
                      backgroundImage: `url(${wallpaper})`,
                    }
                  : undefined
              }
            />
            {wallpaper && <div className="wallpaper-haze" aria-hidden="true" />}
          </div>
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
              <Instrument
                compact={sharedDial(appearance.quality, compact)}
                passScale={
                  !intro && !reduced && appearance.ambient && appearance.quality !== "low"
                    ? scale * window.devicePixelRatio
                    : 0
                }
              />
              <ConsolePanel
                module={module}
                home={home}
                lock={lock}
                hidden={prompt || editing || setupRepo}
              />
              {setupRepo && (
                <form
                  className="console motion-prompt repo-setup"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const username = String(new FormData(event.currentTarget).get("username"));
                    const repos = `https://github.com/${encodeURIComponent(username)}?tab=repositories`;
                    const next = { ...settings, links: { ...settings.links, repos } };
                    openExternal(repos);
                    void saveConfig({ profile: next, display }).then(
                      () => {
                        apply(next);
                        setSetup(false);
                        repoFail(false);
                      },
                      () => repoFail(true),
                    );
                  }}
                >
                  <Glyph name="repos" />
                  <label htmlFor="repo-user">{t("GitHub username")}</label>
                  <input
                    id="repo-user"
                    name="username"
                    autoComplete="off"
                    required
                    maxLength={39}
                    pattern="[a-zA-Z0-9]+(-[a-zA-Z0-9]+)*"
                  />
                  {repoError && <p role="alert">{t("Storage unavailable")}</p>}
                  <button type="submit" className="load">
                    {t("Open repositories")}
                  </button>
                  <button type="button" className="manual" onClick={home}>
                    {t("Cancel")}
                  </button>
                </form>
              )}
              {prompt && (
                <section aria-label={t("Motion controls")} className="console motion-prompt">
                  <Glyph name="display" />
                  <h2>{t("Tilt to explore")}</h2>
                  <p>{t("Use device motion to shift the HUD. You can change this in Display.")}</p>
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
                    {t("Enable motion")}
                  </button>
                  <button type="button" disabled={asking} className="manual" onClick={fallback}>
                    {t("Use touch")}
                  </button>
                </section>
              )}
              <Clock config={view} />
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
              <div className="trace-pan">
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
              </div>
              <div className="utilities">
                {(["settings", "mail"] as const).map((icon) => (
                  <button
                    key={icon}
                    ref={icon === "settings" ? settingsButton : undefined}
                    className="utility"
                    type="button"
                    aria-label={icon === "mail" ? view.labels.mail : t("Settings")}
                    aria-pressed={icon === "settings" ? editing : selected === icon}
                    aria-haspopup={icon === "settings" ? "dialog" : undefined}
                    onClick={() =>
                      icon === "settings" ? navigate(() => edit(true)) : launch(icon)
                    }
                  >
                    <Glyph name={icon} />
                  </button>
                ))}
              </div>

              <nav aria-label={t("Shortcuts")}>
                {shortcuts.map((item, index) => {
                  const corners = primaryCorners[index];
                  return (
                    corners && (
                      <Tile
                        key={item.id}
                        item={{ ...item, label: view.labels[item.id] || item.label }}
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
                <Avatar image={view.avatar} />
                <strong title={view.name}>
                  {settings.name}
                  {view.signature && <small>{view.signature}</small>}
                </strong>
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
                choose={activate}
              />
            </div>
          </div>
          {editing && (
            <Settings
              calibrate={() => calibrate((v) => v + 1)}
              display={display}
              preview={setPreview}
              value={settings}
              base={base}
              warning={warning}
              previewProfile={setDraft}
              onApply={applySettings}
              onClose={() => {
                setPreview(undefined);
                setDraft(undefined);
                edit(false);
                settingsButton.current?.focus({ preventScroll: true });
              }}
            />
          )}
        </main>
      </Locale.Provider>
    </Tools.Provider>
  );
}

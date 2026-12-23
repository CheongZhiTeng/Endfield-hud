import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DataControls, TimeControls } from "./DataControls";
import { DisplayControls } from "./DisplayControls";
import { type Display, defaults } from "./display";
import { useText } from "./locale";
import { saveConfig } from "./preferences";
import { destination, destinations, moduleLabel, type Preferences } from "./registry";

export function Avatar({ image }: { image?: string }) {
  return (
    <span className="portrait" aria-hidden="true">
      {image ? (
        <img alt="" src={image} />
      ) : (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path fill="#142227" d="M0 0H100V100H0Z" />
          <path fill="#237a82" d="M0 0H60L0 68ZM100 42V100H45Z" />
          <path
            fill="#0a1116"
            d="M0 100L9 82L30 73L16 58L13 30L29 8L69 5L89 22L84 62L67 75L94 84L100 100Z"
          />
          <path fill="#62747b" d="M10 100L18 86L37 76L52 89L68 75L90 90L95 100Z" />
          <path fill="#d5deda" d="M17 38L21 22L34 11L67 10L83 23L86 36L69 30L41 31L28 46Z" />
          <path fill="#f9f5df" d="M32 24L41 12L65 12L78 23L60 20Z" />
          <path fill="#819298" d="M18 36L21 25L33 23L28 39ZM40 60L58 65L79 55L72 70L57 80L42 71Z" />
          <path fill="#2c393e" d="M29 46L44 34L80 33L71 52L51 59L34 54Z" />
          <path fill="#6ffaff" d="M39 43L78 37L73 45L52 50Z" />
          <path fill="#effffd" d="M50 43L71 40L63 44L52 46Z" />
          <path fill="#e7b338" d="M17 40L26 36L30 58L23 61ZM62 84L79 74L83 78L69 89Z" />
          <path fill="#e9eae3" d="M17 84L29 78L42 100H27ZM83 82L88 86L81 100H71Z" />
          <path fill="#172427" d="M51 68L68 64L63 70L54 72Z" />
        </svg>
      )}
    </span>
  );
}

async function loadAvatar(file: File) {
  if (file.size > 128 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error();
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = String.fromCharCode(...head);
  const png = tag.startsWith("\x89PNG\r\n\x1a\n");
  const webp = tag.startsWith("RIFF") && tag.slice(8) === "WEBP";
  if (!png && !webp && !tag.startsWith("\xff\xd8\xff")) throw Error();
  const image = await createImageBitmap(file);
  if (image.width > 512 || image.height > 512) {
    image.close();
    throw Error();
  }
  return image;
}
function cropAvatar(image: ImageBitmap, zoom: number, x: number, y: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  const size = Math.min(image.width, image.height) / zoom;
  ctx.drawImage(
    image,
    (image.width - size) * x,
    (image.height - size) * y,
    size,
    size,
    0,
    0,
    160,
    160,
  );
  return canvas.toDataURL("image/png");
}

interface Props {
  calibrate: () => void;
  value: Preferences;
  base: Preferences;
  warning: boolean;
  previewProfile: (p: Preferences) => void;
  display: Display;
  preview: (value: Display) => void;
  onApply: (settings: Preferences, display: Display) => void;
  onClose: () => void;
}
export function Settings({
  base,
  warning,
  previewProfile,
  calibrate,
  value,
  display,
  preview,
  onApply,
  onClose,
}: Props) {
  const t = useText();
  const tabs = ["Profile", "Modules", "Display", "Motion", "Time", "Data"];
  const [search, filter] = useState("");
  const [source, setSource] = useState<ImageBitmap>();
  useEffect(() => () => source?.close(), [source]);
  const [crop, setCrop] = useState({ x: 0.5, y: 0.5, zoom: 1 });
  const dragCrop = useRef<{ x: number; y: number }>(null);
  const reorder = useRef<number | null>(null);
  function adjust(x: number, y: number, zoom: number) {
    if (!source) return;
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    setCrop({ x, y, zoom });
    setDraft({ ...draft, avatar: cropAvatar(source, zoom, x, y) });
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(value);
  useEffect(() => previewProfile(draft), [draft, previewProfile]);
  const [tab, setTab] = useState("profile");
  const scroll = useRef<{ x: number; top: number; active: boolean } | null>(null);
  function back() {
    if (tab === "profile") dialog.current?.close();
    else {
      setTab("profile");
      dialog.current?.querySelector<HTMLButtonElement>(".sections button")?.focus();
    }
  }
  const [appearance, setAppearance] = useState(display);
  function updateAppearance(next: Display) {
    setAppearance(next);
    preview(next);
  }
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [avatarError, setAvatarError] = useState(false);
  const { modules, links } = draft;
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  async function pickAvatar(file: File) {
    setBusy(true);
    setAvatarError(false);
    try {
      const image = await loadAvatar(file);
      setSource(image);
      setCrop({ x: 0.5, y: 0.5, zoom: 1 });
      const avatar = cropAvatar(image, 1, 0.5, 0.5);
      setDraft((current) => ({ ...current, avatar }));
    } catch {
      setAvatarError(true);
    } finally {
      setBusy(false);
    }
  }
  const moved = useRef<{ id: string; delta: number } | null>(null);
  useLayoutEffect(() => {
    if (!moved.current) return;
    const { id, delta } = moved.current;
    moved.current = null;
    const row = dialog.current?.querySelector(`[data-module="${id}"]`);
    const buttons = row?.querySelectorAll<HTMLButtonElement>("button:enabled");
    const target = delta < 0 ? buttons?.[0] : buttons?.[buttons.length - 1];
    target?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  });
  function move(index: number, delta: number) {
    const next = modules.slice();
    const [current] = next.splice(index, 1);
    if (!current) return;
    if (reorder.current === null) moved.current = { id: current.id, delta };
    next.splice(index + delta, 0, current);
    setDraft({ ...draft, modules: next });
  }
  async function save() {
    if (busy) return;
    const name = draft.name.trim();
    if (!name) {
      setTab("profile");
      setError(t("Enter a display name."));
      return;
    }
    const checked: Record<string, string> = {};
    for (const { id, label } of destinations) {
      const url = destination(links[id]);
      if ((!url && !(id === "repos" && links[id] === "")) || !draft.labels[id]?.trim()) {
        setTab("profile");
        setError(`${t("Name and HTTPS URL required")} · ${label}`);
        return;
      }
      checked[id] = url ?? "";
    }
    const profile = { ...draft, name, links: checked, reduceMotion: appearance.reduceMotion };
    setBusy(true);
    setSaving(true);
    try {
      await saveConfig({ profile, display: appearance });
    } catch {
      setError(t("Could not save. Check browser storage."));
      return;
    } finally {
      setSaving(false);
      setBusy(false);
    }
    onApply(profile, appearance);
    dialog.current?.close();
  }
  return (
    <dialog
      ref={dialog}
      data-display={tab === "display"}
      className="settings"
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) back();
      }}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        noValidate
      >
        <header>
          {tab !== "profile" && (
            <button type="button" aria-label={t("Back")} onClick={back}>
              ←
            </button>
          )}
          <h2 id="settings-title">{t("Settings")}</h2>
          <small>0{tabs.findIndex((k) => k.toLowerCase() === tab) + 1} / 06</small>
          <button
            type="button"
            disabled={saving}
            aria-label={t("Close settings")}
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </header>
        <div className="sections">
          {tabs.map((k) => (
            <button
              key={k}
              type="button"
              disabled={busy}
              aria-pressed={tab === k.toLowerCase()}
              onClick={() => {
                setError("");
                setTab(k.toLowerCase());
              }}
            >
              {t(k)}
            </button>
          ))}
          <i
            aria-hidden="true"
            style={{
              transform: `translateX(${tabs.findIndex((k) => k.toLowerCase() === tab) * 100}%)`,
            }}
          />
        </div>
        <div
          className="settings-body"
          key={tab}
          onPointerDown={(e) => {
            scroll.current = null;
            if (
              innerHeight > innerWidth &&
              e.pointerType === "touch" &&
              !(e.target as Element).closest('input[type="range"],.grip,.crop')
            )
              scroll.current = {
                x: e.clientX,

                top: e.currentTarget.scrollTop,
                active: false,
              };
          }}
          onPointerMove={(e) => {
            const drag = scroll.current;
            if (!drag || !e.buttons) return;
            const dx = e.clientX - drag.x;
            if (!drag.active && Math.abs(dx) < 5) return;
            drag.active = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.scrollTop =
              drag.top +
              (dx * e.currentTarget.offsetHeight) / e.currentTarget.getBoundingClientRect().width;
          }}
          onClickCapture={(e) => {
            if (scroll.current?.active && e.detail) {
              e.preventDefault();
              e.stopPropagation();
            }
            scroll.current = null;
          }}
        >
          {tab === "time" ? (
            <TimeControls
              value={draft}
              change={setDraft}
              reset={() =>
                setDraft({
                  ...draft,
                  zone: base.zone,
                  locale: base.locale,
                  seconds: base.seconds,
                  date: base.date,
                  twelve: base.twelve,
                })
              }
            />
          ) : tab === "data" ? (
            <DataControls
              current={{ profile: draft, display: appearance }}
              change={(next) => {
                setDraft(next.profile);
                updateAppearance(next.display);
              }}
              reset={() => {
                setSource(undefined);
                setDraft(base);
                updateAppearance(defaults);
                filter("");
              }}
            />
          ) : tab === "display" || tab === "motion" ? (
            <DisplayControls
              motion={tab === "motion"}
              calibrate={calibrate}
              value={appearance}
              change={updateAppearance}
              busy={busy}
              setBusy={setBusy}
            />
          ) : tab === "modules" ? (
            <>
              <div className="search">
                <input
                  type="search"
                  aria-label={t("Search modules")}
                  placeholder={t("Search modules")}
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
                <span>{modules.filter((m) => m.enabled).length}/27</span>
                <button
                  type="button"
                  onClick={() => {
                    setDraft({
                      ...draft,
                      modules: base.modules.map((m) => modules.find((x) => x.id === m.id) ?? m),
                    });
                    filter("");
                  }}
                >
                  {t("Restore order")}
                </button>
              </div>
              <ol
                className="order"
                onPointerMove={(e) => {
                  if (reorder.current === null || !e.currentTarget.hasPointerCapture(e.pointerId))
                    return;
                  const container = e.currentTarget.parentElement;
                  if (container) {
                    const box = container.getBoundingClientRect();
                    const rotated = innerHeight > innerWidth;
                    const point = rotated ? box.right - e.clientX : e.clientY - box.top;
                    const size = rotated ? box.width : box.height;
                    if (point < size * 0.1) container.scrollTop -= 14;
                    if (point > size * 0.9) container.scrollTop += 14;
                  }
                  const row = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest("li[data-index]");
                  if (!row) return;
                  const target = Number(row.getAttribute("data-index"));
                  if (target !== reorder.current) {
                    move(reorder.current, target - reorder.current);
                    reorder.current = target;
                  }
                }}
                onLostPointerCapture={() => {
                  reorder.current = null;
                }}
              >
                {modules.map(({ id, enabled }, index) => {
                  const label = t(moduleLabel(id) ?? id);
                  if (
                    ![label, id, moduleLabel(id)]
                      .join(" ")
                      .toLowerCase()
                      .includes(search.trim().toLowerCase())
                  )
                    return null;
                  return (
                    <li key={id} data-module={id} data-index={index}>
                      <span
                        className="grip"
                        aria-hidden="true"
                        onPointerDown={(e) => {
                          e.currentTarget.closest("ol")?.setPointerCapture(e.pointerId);
                          reorder.current = index;
                        }}
                      >
                        ⠿
                      </span>
                      <label>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => {
                            setDraft({
                              ...draft,
                              modules: modules.map((item) =>
                                item.id === id ? { id, enabled: !enabled } : item,
                              ),
                            });
                          }}
                        />
                        <small>{id}</small>
                        {label}
                      </label>
                      <button
                        type="button"
                        aria-label={`Move ${label} up`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${label} down`}
                        disabled={index === modules.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        ↓
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <>
              <div className="identity">
                <div
                  className="crop"
                  title={t("Drag to crop")}
                  onPointerDown={(e) => {
                    if (source) {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      dragCrop.current = { x: e.clientX, y: e.clientY };
                    }
                  }}
                  onPointerMove={(e) => {
                    const at = dragCrop.current;
                    if (!source || !at || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const dx = e.clientX - at.x,
                      dy = e.clientY - at.y,
                      rotated = innerHeight > innerWidth;
                    const size = Math.min(source.width, source.height) / crop.zoom;
                    const ratio = size / e.currentTarget.getBoundingClientRect().width;
                    adjust(
                      crop.x - ((rotated ? dy : dx) * ratio) / Math.max(1, source.width - size),
                      crop.y - ((rotated ? -dx : dy) * ratio) / Math.max(1, source.height - size),
                      crop.zoom,
                    );
                    dragCrop.current = { x: e.clientX, y: e.clientY };
                  }}
                >
                  <Avatar image={draft.avatar} />
                </div>
                <div>
                  <label>
                    {t("Display name")}
                    <input
                      type="text"
                      maxLength={24}
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </label>
                  <input
                    aria-label={t("Choose avatar")}
                    type="file"
                    disabled={busy}
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void pickAvatar(file);
                      e.target.value = "";
                    }}
                  />
                  {draft.avatar && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSource(undefined);
                        setDraft({ ...draft, avatar: undefined });
                      }}
                    >
                      {t("Remove image")}
                    </button>
                  )}
                </div>
              </div>
              {source && (
                <label className="slider">
                  {t("Drag to crop")} · {t("Zoom")}
                  <input
                    type="range"
                    min="1"
                    max="4"
                    step=".05"
                    value={crop.zoom}
                    onChange={(e) => adjust(crop.x, crop.y, e.target.valueAsNumber)}
                  />
                  <span>{crop.zoom}×</span>
                </label>
              )}
              <p className="help" role={avatarError ? "alert" : undefined}>
                {avatarError ? t("Image rejected.") : ""}PNG / JPEG / WebP · ≤ 128 KiB · ≤ 512 × 512
                px
              </p>
              <label className="motion">
                <input
                  type="checkbox"
                  checked={appearance.reduceMotion}
                  onChange={(e) =>
                    updateAppearance({ ...appearance, reduceMotion: e.target.checked })
                  }
                />
                {t("Reduce motion")}
              </label>
              <label className="destination">
                {t("Signature")}
                <input
                  type="text"
                  maxLength={48}
                  value={draft.signature}
                  onChange={(e) => setDraft({ ...draft, signature: e.target.value })}
                />
              </label>
              {(["card", "trim"] as const).map((k) => (
                <label key={k} className="slider">
                  {t(k === "card" ? "Card background" : "Card accent")}
                  <input
                    type="color"
                    value={draft[k]}
                    onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                  />
                </label>
              ))}
              <h3>{t("Shortcut destinations")}</h3>
              {destinations.map(({ id, label }) => (
                <div key={id} className="destination">
                  <input
                    type="text"
                    aria-label={`${t("Profile")} · ${id}`}
                    maxLength={20}
                    value={draft.labels[id]}
                    onChange={(e) =>
                      setDraft({ ...draft, labels: { ...draft.labels, [id]: e.target.value } })
                    }
                  />
                  <input
                    type="url"
                    aria-label={label}
                    maxLength={2048}
                    autoComplete="off"
                    spellCheck={false}
                    value={links[id]}
                    onChange={(e) =>
                      setDraft({ ...draft, links: { ...links, [id]: e.target.value } })
                    }
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSource(undefined);
                  setDraft({
                    ...draft,
                    name: base.name,
                    signature: base.signature,
                    avatar: base.avatar,
                    card: base.card,
                    trim: base.trim,
                    links: base.links,
                    labels: base.labels,
                  });
                }}
              >
                {t("Restore profile")}
              </button>
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <span>
            {draft !== value || appearance !== display
              ? t("Unsaved")
              : warning
                ? t("Storage unavailable")
                : t("This browser")}
          </span>
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()}>
            {t("Cancel")}
          </button>
          <button type="submit" disabled={busy}>
            {t("Apply")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DisplayControls } from "./DisplayControls";
import { type Display, displayStore } from "./display";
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

// Local preview only. Decode a raster image and keep a cropped copy in memory.
async function cropAvatar(file: File) {
  if (file.size > 128 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error();
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = String.fromCharCode(...head);
  const png = tag.startsWith("\x89PNG\r\n\x1a\n");
  const webp = tag.startsWith("RIFF") && tag.slice(8) === "WEBP";
  if (!png && !webp && !tag.startsWith("\xff\xd8\xff")) throw Error();
  const image = await createImageBitmap(file);
  try {
    if (image.width > 512 || image.height > 512) throw Error();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    const size = Math.min(image.width, image.height);
    ctx.drawImage(
      image,
      (image.width - size) / 2,
      (image.height - size) / 2,
      size,
      size,
      0,
      0,
      160,
      160,
    );
    return canvas.toDataURL("image/png");
  } finally {
    image.close();
  }
}

interface Props {
  calibrate: () => void;
  value: Preferences;
  display: Display;
  preview: (value: Display) => void;
  onApply: (settings: Preferences, display: Display) => void;
  onClose: () => void;
}
export function Settings({ calibrate, value, display, preview, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(value);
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
      const avatar = await cropAvatar(file);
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
    moved.current = { id: current.id, delta };
    next.splice(index + delta, 0, current);
    setDraft({ ...draft, modules: next });
  }
  async function save() {
    if (busy) return;
    const name = draft.name.trim();
    if (!name) {
      setTab("profile");
      setError("Enter a display name.");
      return;
    }
    const checked: Record<string, string> = {};
    for (const { id, label } of destinations) {
      const url = destination(links[id]);
      if (!url) {
        setTab("profile");
        setError(`Enter an HTTPS URL without embedded credentials for ${label}.`);
        return;
      }
      checked[id] = url;
    }
    if (appearance !== display) {
      setBusy(true);
      setSaving(true);
      try {
        await displayStore(appearance);
      } catch {
        setError("Cannot save display settings. Check browser storage or cancel.");
        return;
      } finally {
        setSaving(false);
        setBusy(false);
      }
    }
    onApply({ ...draft, name, links: checked, reduceMotion: appearance.reduceMotion }, appearance);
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
            <button type="button" aria-label="Back" onClick={back}>
              ←
            </button>
          )}
          <h2 id="settings-title">Settings</h2>
          <button
            type="button"
            disabled={saving}
            aria-label="Close settings"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </header>
        <div className="sections">
          <button
            type="button"
            disabled={busy}
            aria-pressed={tab === "profile"}
            onClick={() => setTab("profile")}
          >
            Profile &amp; links
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={tab === "modules"}
            onClick={() => setTab("modules")}
          >
            Modules ({modules.filter((m) => m.enabled).length})
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={tab === "display"}
            onClick={() => setTab("display")}
          >
            Display
          </button>
        </div>
        <div
          className="settings-body"
          key={tab}
          onPointerDown={(e) => {
            scroll.current = null;
            if (
              innerHeight > innerWidth &&
              e.pointerType === "touch" &&
              !(e.target as Element).closest('input[type="range"]')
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
          {tab === "display" ? (
            <DisplayControls
              calibrate={calibrate}
              value={appearance}
              change={updateAppearance}
              busy={busy}
              setBusy={setBusy}
            />
          ) : tab === "modules" ? (
            <ol className="order">
              {modules.map(({ id, enabled }, index) => {
                const label = moduleLabel(id);
                return (
                  <li key={id} data-module={id}>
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
          ) : (
            <>
              <div className="identity">
                <Avatar image={draft.avatar} />
                <div>
                  <label>
                    Display name
                    <input
                      type="text"
                      maxLength={24}
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </label>
                  <input
                    aria-label="Choose avatar"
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
                      onClick={() => setDraft({ ...draft, avatar: undefined })}
                    >
                      Remove image
                    </button>
                  )}
                </div>
              </div>
              <p className="help" role={avatarError ? "alert" : undefined}>
                {avatarError ? "Image rejected. " : ""}PNG, JPEG or WebP · Up to 128 KiB and 512 ×
                512 px
              </p>
              <label className="motion">
                <input
                  type="checkbox"
                  checked={appearance.reduceMotion}
                  onChange={(e) =>
                    updateAppearance({ ...appearance, reduceMotion: e.target.checked })
                  }
                />
                Reduce motion
              </label>
              <h3>Shortcut destinations</h3>
              {destinations.map(({ id, label }) => (
                <label key={id} className="destination">
                  {label}
                  <input
                    type="url"
                    maxLength={2048}
                    autoComplete="off"
                    spellCheck={false}
                    value={links[id]}
                    onChange={(e) =>
                      setDraft({ ...draft, links: { ...links, [id]: e.target.value } })
                    }
                  />
                </label>
              ))}
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <span>{tab === "display" ? "Local display" : "Session settings"}</span>
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Apply
          </button>
        </footer>
      </form>
    </dialog>
  );
}

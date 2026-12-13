import { useEffect, useRef, useState } from "react";
import { destination, destinations, moduleLabel, type Preferences } from "./registry";

export function Avatar({ image }: { image?: string }) {
  return (
    <span className="portrait" aria-hidden="true">
      {image ? (
        <img alt="" src={image} />
      ) : (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path
            fill="currentColor"
            d="M48 14a19 19 0 1 1 0 38 19 19 0 1 1 0-38M12 94V83Q12 58 48 58T85 83V94Z"
          />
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
  value: Preferences;
  onApply: (settings: Preferences) => void;
  onClose: () => void;
}
export function Settings({ value, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(value);
  const [showModules, setShowModules] = useState(false);
  const [busy, setBusy] = useState(false);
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
  function move(index: number, delta: number) {
    const next = modules.slice();
    const [current] = next.splice(index, 1);
    if (!current) return;
    next.splice(index + delta, 0, current);
    setDraft({ ...draft, modules: next });
  }
  function save() {
    if (busy) return;
    const name = draft.name.trim();
    if (!name) {
      setShowModules(false);
      setError("Enter a display name.");
      return;
    }
    const checked: Record<string, string> = {};
    for (const { id, label } of destinations) {
      const url = destination(links[id]);
      if (!url) {
        setShowModules(false);
        setError(`Enter an HTTPS URL without embedded credentials for ${label}.`);
        return;
      }
      checked[id] = url;
    }
    onApply({ ...draft, name, links: checked });
    dialog.current?.close();
  }
  return (
    <dialog ref={dialog} className="settings" aria-labelledby="settings-title" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        noValidate
      >
        <header>
          <h2 id="settings-title">Settings</h2>
          <button type="button" aria-label="Close settings" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <div className="sections">
          <button type="button" aria-pressed={!showModules} onClick={() => setShowModules(false)}>
            Profile &amp; links
          </button>
          <button type="button" aria-pressed={showModules} onClick={() => setShowModules(true)}>
            Modules ({modules.filter((m) => m.enabled).length})
          </button>
        </div>
        <div className="settings-body" key={String(showModules)}>
          {showModules ? (
            <ol className="order">
              {modules.map(({ id, enabled }, index) => {
                const label = moduleLabel(id);
                return (
                  <li key={id}>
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
                  checked={draft.reduceMotion}
                  onChange={(e) => setDraft({ ...draft, reduceMotion: e.target.checked })}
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
          <span>Changes last until reload.</span>
          <button type="button" onClick={() => dialog.current?.close()}>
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

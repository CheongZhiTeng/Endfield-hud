import { useState } from "react";
import { useText } from "../hud/locale";
import { destination, moduleRegistry, openExternal } from "../hud/registry";
import { githubLink, type LinkId, type Snapshot, services, validate } from "./model";
import { useTools } from "./runtime";
import { transact } from "./store";

export function LinkEditor({ id, manual = false }: { id: LinkId; manual?: boolean }) {
  const { data, setLink } = useTools(),
    t = useText();
  const current = data.links[id] ?? services[id];
  const [draft, edit] = useState<{ base: string; url: string }>();
  const url = draft?.url ?? current;
  const conflict = !!draft && draft.base !== current && draft.url !== current;
  const [busy, save] = useState(false);
  function set(value: string) {
    edit(value === current ? undefined : { base: draft?.base ?? current, url: value });
  }
  const [source, configure] = useState<{ base: string; repo: string; branch: string }>();
  const base = draft?.base ?? current;
  const { repo, branch } = source?.base === base ? source : { repo: "", branch: "main" };
  const [message, notify] = useState("");
  const github = id === "037" || id === "038";
  const target = destination(url);
  const cloud = id === "041" || id === "044";
  const ok =
    target &&
    (!cloud || new URL(target).hostname === "dash.cloudflare.com") &&
    (!github || new URL(target).hostname === "github.com");
  return (
    <div className="service">
      {conflict && (
        <div role="alert">
          {t("Changed elsewhere")}
          <button
            type="button"
            onClick={() => {
              edit(undefined);
              configure(undefined);
              notify("");
            }}
          >
            {t("Reload")}
          </button>
          <button type="button" onClick={() => edit({ url, base: current })}>
            {t("Keep draft")}
          </button>
        </div>
      )}
      {github && (
        <>
          <label>
            {t("Repository")}
            <input
              disabled={busy}
              value={repo}
              placeholder="owner/repo"
              onChange={(e) => {
                notify("");
                configure({ base, repo: e.target.value, branch });
                set(githubLink(id, e.target.value, branch));
              }}
            />
          </label>
          {id === "037" && (
            <label>
              {t("Branch")}
              <input
                disabled={busy}
                value={branch}
                onChange={(e) => {
                  notify("");
                  configure({ base, repo, branch: e.target.value });
                  set(githubLink(id, repo, e.target.value));
                }}
              />
            </label>
          )}
        </>
      )}
      <label>
        {t("HTTPS link")}
        <input
          disabled={busy}
          type="url"
          value={url}
          maxLength={2048}
          placeholder={cloud ? "https://dash.cloudflare.com/…" : "https://"}
          onChange={(e) => {
            configure(undefined);
            set(e.target.value);
            notify("");
          }}
        />
      </label>
      {cloud && (
        <button type="button" onClick={() => openExternal("https://dash.cloudflare.com/")}>
          Cloudflare ↗
        </button>
      )}
      <div className="bar">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            notify("");
            set(services[id]);
            configure(undefined);
          }}
        >
          {t("Reset")}
        </button>
        <button
          type="button"
          className="action"
          disabled={busy || conflict || (!ok && (!!url || !data.links[id]))}
          onClick={async () => {
            save(true);
            const ok = await setLink(
              id,
              url && target !== services[id] ? (target ?? "") : "",
              current,
            );
            save(false);
            if (ok) {
              edit(undefined);
              configure(undefined);
            }
            notify(ok ? "Saved" : "Storage unavailable");
          }}
        >
          {t("Save link")}
        </button>
        {!manual && (
          <button type="button" disabled={conflict || !ok} onClick={() => openExternal(target)}>
            {t("Open")} ↗
          </button>
        )}
      </div>
      <div role="status">{!conflict && t(url && !ok ? "Check HTTPS link" : message)}</div>
    </div>
  );
}

export function ModuleData() {
  const { data, run, status } = useTools();
  const t = useText();
  const [id, select] = useState<LinkId>("031");
  const [pending, preview] = useState<Snapshot>();
  const [message, notify] = useState("");
  const count = (value: Snapshot) =>
    Object.values(value.lists).reduce((n, list) => n + list.length, 0);
  async function read(file: File) {
    preview(undefined);
    try {
      if (file.size > 32 * 1024 * 1024) throw Error();
      const parsed = validate(JSON.parse(await file.text()));
      if (Object.keys(parsed.links).length) throw Error();
      preview(parsed);
      notify("");
    } catch {
      notify("Invalid backup");
    }
  }
  async function download() {
    let snapshot: Snapshot;
    try {
      snapshot = await transact();
      notify("");
    } catch {
      notify("Storage unavailable");
      return;
    }
    const file = new Blob([JSON.stringify({ ...snapshot, links: {} })], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = "endfield-records.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <div className="module-data">
      <h3>{t("External services")}</h3>
      <p className="help">{t("Saved separately from Apply")}</p>
      <select
        aria-label={t("External services")}
        value={id}
        onChange={(e) => select(e.target.value as LinkId)}
      >
        {moduleRegistry
          .filter((m) => m.kind === "link")
          .map((m) => (
            <option value={m.id} key={m.id}>
              {m.id} · {t(m.label)}
            </option>
          ))}
      </select>
      <LinkEditor manual key={id} id={id} />
      <h3>
        {t("Module records")} / {count(data)}
      </h3>
      <p className="help">
        {t("Private file. Includes notes and bookmarks. Excludes service settings.")}
      </p>
      <button type="button" disabled={!!status && status !== "Saved"} onClick={download}>
        {t("Export records")}
      </button>
      <label className="backup">
        {t("Import records")}
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
        />
      </label>
      {pending && (
        <div>
          <h3>
            {t("Replace all records")} · {count(data)} → {count(pending)}
          </h3>
          {moduleRegistry
            .filter((m) => m.kind === "records")
            .map((m) => (
              <div key={m.id}>
                {t(m.label)} · {data.lists[m.id]?.length ?? 0} → {pending.lists[m.id]?.length ?? 0}
              </div>
            ))}
          <button
            type="button"
            onClick={async () => {
              if (!confirm(t("Replace all records?"))) return;
              const ok = await run((s) => ({ ...s, lists: pending.lists }));
              if (ok) preview(undefined);
              notify(ok ? "Saved" : "Storage unavailable");
            }}
          >
            {t("Replace all records")}
          </button>
        </div>
      )}
      <p role="status">{t(message)}</p>
    </div>
  );
}

import { useContext, useRef, useState } from "react";
import { Locale, useText } from "../hud/locale";
import { openExternal } from "../hud/registry";
import {
  choices,
  columns,
  dayMs,
  type Field,
  fields,
  type RecordId,
  type Row,
  remaining,
  reminder,
  streak,
  validFields,
} from "./model";
import { useTools } from "./runtime";

function monthGrid(month: string) {
  const start = Date.parse(`${month}-01`);
  const last = new Date(start);
  last.setUTCMonth(last.getUTCMonth() + 1);
  return Array.from({ length: (last.getTime() - start) / dayMs }, (_, i) =>
    new Date(start + i * dayMs).toISOString().slice(0, 10),
  );
}
function Habit({ row, save }: { row: Row; save: (row: Row) => void }) {
  const t = useText(),
    { day } = useTools();
  const locale = useContext(Locale);
  const [month, select] = useState(day.slice(0, 7));
  const dates = monthGrid(month),
    elapsed = dates.filter((d) => d <= day);
  const rate = Math.round(
    (100 * elapsed.filter((d) => row.days.includes(d)).length) / Math.max(1, elapsed.length),
  );
  function toggle(date: string) {
    save({
      ...row,
      days: row.days.includes(date) ? row.days.filter((d) => d !== date) : [...row.days, date],
    });
  }
  return (
    <div className="habit">
      <button type="button" aria-pressed={row.days.includes(day)} onClick={() => toggle(day)}>
        {t("Today")} {row.days.includes(day) ? "✓" : "+"}
      </button>
      <details>
        <summary>
          {t("Streak")} · {streak(row.days, day)} / {month} · {rate}%
        </summary>
        <input
          type="month"
          aria-label={t("Month")}
          value={month}
          max={day.slice(0, 7)}
          onChange={(e) => {
            if (/^\d{4}-\d\d$/.test(e.target.value) && e.target.value <= day.slice(0, 7))
              select(e.target.value);
          }}
        />
        <div className="calendar">
          {Array.from({ length: 7 }, (_, i) => (
            <b key={i.toString()}>
              {new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
                Date.UTC(2025, 5, 1 + i),
              )}
            </b>
          ))}
          {dates.map((date, i) => (
            <button
              key={date}
              type="button"
              style={i ? undefined : { gridColumn: new Date(date).getUTCDay() + 1 }}
              aria-label={date}
              disabled={date > day}
              aria-pressed={row.days.includes(date)}
              onClick={() => toggle(date)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
function Details({ row, id }: { row: Row; id: RecordId }) {
  const { day, zone } = useTools(),
    t = useText(),
    locale = useContext(Locale);
  const v = row.values;
  const date = v.due,
    days = date ? remaining(date, day) : 0;
  const ratio = (Number(v.used) * 100) / Number(v.cap);
  return (
    <>
      {date && (
        <span className={days < 0 ? "late" : days <= 7 ? "near" : ""}>
          {date} ·{" "}
          {days === 0 ? t("Today") : new Intl.RelativeTimeFormat(locale).format(days, "day")}{" "}
          {id === "042" && reminder(days) && days !== 0 && <b> / {t(reminder(days))}</b>}
        </span>
      )}
      {v.priority && <span>{t(v.priority)}</span>}
      {v.note && <div className="snippet">{v.note}</div>}
      {v.status && <span>{t(v.status)}</span>}
      {v.group && <span>{v.group}</span>}
      {v.url && (
        <button type="button" className="jump" onClick={() => openExternal(v.url)}>
          ↗ {new URL(v.url).hostname}
        </button>
      )}
      {id === "096" && <span>{t(row.done ? "Enrolled" : "Not enrolled")}</span>}
      {id === "046" && (
        <div>
          → {v.target} · {v.purpose}
        </div>
      )}
      {id === "050" && (
        <div className={ratio >= 100 ? "late" : ratio >= 80 ? "near" : ""}>
          {v.used} / {v.cap} {v.unit} · {Number(ratio.toFixed(1))}%
          <progress value={Math.min(ratio, 100)} max="100" />
          {t("Remaining")} · {Number((Number(v.cap) - Number(v.used)).toFixed(6))} {v.unit}
        </div>
      )}
      {v.more && <div className="snippet">{v.more}</div>}
      {["042", "046", "050"].includes(id) && (
        <time>
          {t("Manual")} ·{" "}
          {new Date(row.updated).toLocaleString(locale, {
            timeZone: zone === "auto" ? undefined : zone,
          })}
        </time>
      )}
    </>
  );
}
function label(id: RecordId, key: Field) {
  if (key !== "title") return fields[key];
  return (
    (
      {
        "042": "Domain",
        "046": "Subdomain",
        "050": "Resource",
        "074": "Game",
        "096": "Service",
      } as Partial<Record<RecordId, string>>
    )[id] ?? "Title"
  );
}
function blank(id: RecordId): Row {
  const values: Row["values"] = {};
  for (const k of columns[id]) values[k] = choices[k]?.[0] ?? "";
  return { values, key: crypto.randomUUID(), done: false, updated: Date.now(), days: [] };
}
export default function Records({ id, expand }: { id: RecordId; expand: () => void }) {
  const { data, update, status } = useTools();
  const t = useText();
  const rows = data.lists[id] ?? [];
  const [draft, edit] = useState<Row>();
  const [search, query] = useState("");
  const [filter, select] = useState("");
  const [error, fail] = useState("");
  const revision = useRef(0);
  const [saving, setSaving] = useState(false);
  const options =
    id === "002"
      ? ["Pending", "Completed"]
      : id === "073"
        ? choices.status
        : id === "005"
          ? Array.from(new Set(rows.map((r) => r.values.group).filter((x): x is string => !!x)))
          : undefined;
  const visible = rows.filter(
    (r) =>
      Object.values(r.values).join(" ").toLowerCase().includes(search.trim().toLowerCase()) &&
      (!filter ||
        (id === "002"
          ? r.done
            ? "Completed"
            : "Pending"
          : id === "005"
            ? r.values.group
            : r.values.status) === filter),
  );
  if (id === "005")
    visible.sort((a, b) => (a.values.group ?? "").localeCompare(b.values.group ?? ""));
  if (id === "074")
    visible.sort((a, b) => (a.values.title ?? "").localeCompare(b.values.title ?? ""));
  if (id === "003")
    visible.sort((a, b) => Number(b.done) - Number(a.done) || b.updated - a.updated);
  if (["042", "072", "002"].includes(id))
    visible.sort((a, b) => (a.values.due || "z").localeCompare(b.values.due || "z"));
  function save(row: Row) {
    const fresh = { ...row, updated: Date.now() };
    return update(id, (list) =>
      list.some((r) => r.key === row.key)
        ? list.map((r) => (r.key === row.key ? fresh : r))
        : [fresh, ...list],
    );
  }
  function modify(row: Row) {
    edit(row);
    fail("");
    if (id === "003" && validFields(id, row.values)) {
      const rev = ++revision.current;
      setSaving(true);
      void save(row).then((ok) => {
        if (rev === revision.current) {
          setSaving(false);
          if (!ok) fail("Storage unavailable");
        }
      });
    }
  }
  function start(row: Row) {
    edit(row);
    fail("");
    expand();
    requestAnimationFrame(() => document.getElementById("field-title")?.focus());
  }
  if (draft)
    return (
      <form
        className="editor"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!validFields(id, draft.values)) {
            fail("Check required fields");
            return;
          }
          setSaving(true);
          const ok = await save(draft);
          setSaving(false);
          if (ok) {
            edit(undefined);
            query("");
            select("");
          } else fail("Storage unavailable");
        }}
      >
        {id === "003" && (
          <div className="hint">
            {t("Auto-save with title")} · {saving ? t("Saving") : t(status)}
          </div>
        )}
        {id === "096" && (
          <div className="hint">{t("Service names only. Never enter keys or passwords.")}</div>
        )}
        <div className="edit-grid">
          {columns[id].map((k) => {
            const value = draft.values[k] ?? "";
            const change = (val: string) =>
              modify({ ...draft, values: { ...draft.values, [k]: val } });
            const required = !(
              ["note", "more", "group", "purpose", "unit"].includes(k) ||
              (k === "due" && id === "002")
            );
            return (
              <label
                htmlFor={`field-${k}`}
                key={k}
                className={k === "note" || k === "more" ? "wide" : ""}
              >
                <span>
                  {t(label(id, k))} {required ? "*" : ""}
                </span>
                {choices[k] ? (
                  <select id={`field-${k}`} value={value} onChange={(e) => change(e.target.value)}>
                    {choices[k].map((x) => (
                      <option key={x} value={x}>
                        {t(x)}
                      </option>
                    ))}
                  </select>
                ) : k === "note" || k === "more" ? (
                  <textarea
                    id={`field-${k}`}
                    rows={k === "note" ? 7 : 3}
                    value={value}
                    maxLength={k === "note" ? 40000 : 2000}
                    onChange={(e) => change(e.target.value)}
                  />
                ) : (
                  <input
                    id={`field-${k}`}
                    required={required}
                    value={value}
                    maxLength={k === "url" ? 2048 : 140}
                    type={k === "due" ? "date" : k === "url" ? "url" : "text"}
                    inputMode={["used", "cap", "fps"].includes(k) ? "decimal" : undefined}
                    onChange={(e) => change(e.target.value)}
                  />
                )}
              </label>
            );
          })}
        </div>
        {id === "096" && (
          <label>
            <input
              type="checkbox"
              checked={draft.done}
              onChange={(e) => modify({ ...draft, done: e.target.checked })}
            />
            {t("Enrolled")}
          </label>
        )}
        {error && <div role="alert">{t(error)}</div>}
        <div className="bar">
          <button type="button" disabled={saving} onClick={() => edit(undefined)}>
            {t(id === "003" ? "Back" : "Cancel")}
          </button>
          <button type="submit" className="action" disabled={saving}>
            {t("Save")}
          </button>
        </div>
      </form>
    );
  return (
    <>
      <div className="bar">
        <input
          type="search"
          aria-label={t("Search")}
          placeholder={t("Search")}
          value={search}
          onChange={(e) => query(e.target.value)}
        />
        {options && (
          <select aria-label={t("Filter")} value={filter} onChange={(e) => select(e.target.value)}>
            <option value="">{t("All")}</option>
            {options.map((x) => (
              <option key={x} value={x}>
                {id === "005" ? x : t(x)}
              </option>
            ))}
          </select>
        )}
        <button
          className="action"
          type="button"
          disabled={status === "Loading"}
          onClick={() => start(blank(id))}
        >
          ＋ {t("Add")}
        </button>
      </div>
      {id === "096" && (
        <div className="hint">{t("Service names only. Never enter keys or passwords.")}</div>
      )}
      {id === "049" && rows.length > 0 && (
        <div className="bar">
          <progress value={rows.filter((r) => r.done).length} max={rows.length} />
          {rows.filter((r) => r.done).length}/{rows.length}
          <button
            type="button"
            onClick={() => {
              if (confirm(t("Reset progress?")))
                void update(id, (list) => list.map((r) => ({ ...r, done: false })));
            }}
          >
            {t("Reset")}
          </button>
        </div>
      )}
      {!visible.length && (
        <div className="empty-tool">{t(search || filter ? "No matches" : "No entries")}</div>
      )}
      <div className={id === "074" ? "compare" : "entries"}>
        {visible.map((row) => (
          <article key={row.key} data-done={(id === "002" || id === "049") && row.done}>
            <div className="line">
              {["002", "049", "003", "096"].includes(id) && (
                <button
                  type="button"
                  aria-label={t(id === "003" ? "Pin" : id === "096" ? "Enrolled" : "Complete")}
                  aria-pressed={row.done}
                  onClick={() => void save({ ...row, done: !row.done })}
                >
                  {id === "003" ? "★" : row.done ? "✓" : "○"}
                </button>
              )}
              <button
                className="row-title"
                type="button"
                title={t("Edit")}
                onClick={() => start(row)}
              >
                {row.values.title}
              </button>
              <button
                type="button"
                aria-label={t("Delete")}
                onClick={() => {
                  if (confirm(t("Delete entry?")))
                    void update(id, (list) => list.filter((r) => r.key !== row.key));
                }}
              >
                ×
              </button>
            </div>
            <div className="meta">
              {id === "074" ? (
                columns[id].slice(1).map((k) => (
                  <div key={k}>
                    {t(fields[k])} · {row.values[k] || "—"}
                  </div>
                ))
              ) : (
                <Details id={id} row={row} />
              )}
            </div>
            {id === "008" && <Habit row={row} save={save} />}
          </article>
        ))}
      </div>
    </>
  );
}

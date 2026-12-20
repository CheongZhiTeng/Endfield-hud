import { useContext, useMemo, useState } from "react";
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
} from "./model";
import { useTools } from "./runtime";
import { Conflict } from "./store";
import { sameVersion, useDraft } from "./useDraft";

function monthGrid(month: string) {
  const start = Date.parse(`${month}-01`);
  const last = new Date(start);
  last.setUTCMonth(last.getUTCMonth() + 1);
  return Array.from({ length: (last.getTime() - start) / dayMs }, (_, i) =>
    new Date(start + i * dayMs).toISOString().slice(0, 10),
  );
}
function Habit({
  row,
  toggle,
  expand,
}: {
  row: Row;
  toggle: (date: string) => void;
  expand: () => void;
}) {
  const t = useText(),
    { day } = useTools();
  const locale = useContext(Locale);
  const [month, select] = useState(day.slice(0, 7));
  const dates = monthGrid(month),
    elapsed = dates.filter((d) => d <= day);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const rate = Math.round(
    (100 * elapsed.filter((d) => row.days.includes(d)).length) / Math.max(1, elapsed.length),
  );
  return (
    <div className="habit">
      <button type="button" aria-pressed={row.days.includes(day)} onClick={() => toggle(day)}>
        {t("Today")} {row.days.includes(day) ? "✓" : "+"}
      </button>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open && e.currentTarget.closest(".compact")) expand();
        }}
      >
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
            <b key={i.toString()}>{weekday.format(Date.UTC(2025, 5, 1 + i))}</b>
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
      {v.note && <div className="snippet">{v.note.slice(0, 400)}</div>}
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
  const { draft, begin, modify, submit, leave, close, error, draftStatus } = useDraft(id);
  const saving = draftStatus === "Saving";
  const [search, query] = useState("");
  const [filter, select] = useState("");
  const [page, paginate] = useState(0);
  const pageSize = 30;
  const { options, visible } = useMemo(() => {
    const needle = search.trim().toLowerCase();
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
        (!needle ||
          Object.values(r.values).some((value) => value.toLowerCase().includes(needle))) &&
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
    return { options, visible };
  }, [rows, id, search, filter]);
  const last = Math.max(0, Math.ceil(visible.length / pageSize) - 1);
  const current = Math.min(page, last);
  function patch(key: string, change: (row: Row) => Partial<Row>) {
    return update(id, (list) => {
      const latest = list.find((r) => r.key === key);
      if (!latest) throw new Conflict();
      return list.map((r) =>
        r === latest ? { ...r, ...change(r), updated: Math.max(r.updated + 1, Date.now()) } : r,
      );
    });
  }
  function start(row: Row) {
    begin(
      row,
      rows.find((r) => r.key === row.key),
    );
    expand();
    requestAnimationFrame(() => document.getElementById("field-title")?.focus());
  }
  if (draft)
    return (
      <form
        className="editor"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await submit(draft)) {
            query("");
            select("");
            paginate(0);
          }
        }}
      >
        {id === "003" && (
          <div className="hint" role="status">
            {t("Auto-save with title")} · {t(draftStatus)}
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
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              if (id !== "003" || (await leave())) close();
            }}
          >
            {t(id === "003" ? "Back" : "Cancel")}
          </button>
          {error === "Changed elsewhere" ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const latest = rows.find((r) => r.key === draft.key);
                  if (latest) begin(latest, latest);
                  else close();
                }}
              >
                {t("Reload")}
              </button>
              <button
                type="button"
                className="action"
                disabled={saving}
                onClick={() => void submit(draft, true)}
              >
                {t("Save copy")}
              </button>
            </>
          ) : (
            <button type="submit" className="action" disabled={saving}>
              {t("Save")}
            </button>
          )}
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
          onChange={(e) => {
            query(e.target.value);
            paginate(0);
          }}
        />
        {options && (
          <select
            aria-label={t("Filter")}
            value={filter}
            onChange={(e) => {
              select(e.target.value);
              paginate(0);
            }}
          >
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
      {last > 0 && (
        <div className="bar pages">
          <button
            type="button"
            aria-label={t("Previous page")}
            disabled={!current}
            onClick={() => paginate(current - 1)}
          >
            ‹
          </button>
          <span>
            {current + 1} / {last + 1} · {visible.length}
          </span>
          <button
            type="button"
            aria-label={t("Next page")}
            disabled={current === last}
            onClick={() => paginate(current + 1)}
          >
            ›
          </button>
        </div>
      )}
      <div className={id === "074" ? "compare" : "entries"}>
        {visible.slice(current * pageSize, (current + 1) * pageSize).map((row) => (
          <article key={row.key} data-done={(id === "002" || id === "049") && row.done}>
            <div className="line">
              {["002", "049", "003", "096"].includes(id) && (
                <button
                  type="button"
                  aria-label={t(id === "003" ? "Pin" : id === "096" ? "Enrolled" : "Complete")}
                  aria-pressed={row.done}
                  onClick={() => void patch(row.key, (r) => ({ done: !r.done }))}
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
                    void update(id, (list) => {
                      if (
                        !sameVersion(
                          row,
                          list.find((r) => r.key === row.key),
                        )
                      )
                        throw new Conflict();
                      return list.filter((r) => r.key !== row.key);
                    });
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
            {id === "008" && (
              <Habit
                expand={expand}
                row={row}
                toggle={(date) =>
                  void patch(row.key, (r) => ({
                    days: r.days.includes(date)
                      ? r.days.filter((d) => d !== date)
                      : [...r.days, date],
                  }))
                }
              />
            )}
          </article>
        ))}
      </div>
    </>
  );
}

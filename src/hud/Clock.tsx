import { useEffect, useState } from "react";
import type { Preferences } from "./registry";

export function Clock({ config: c }: { config: Preferences }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const timeZone = c.zone === "auto" ? Intl.DateTimeFormat().resolvedOptions().timeZone : c.zone;
  const options = {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: c.twelve ? "h12" : "h23",
    timeZoneName: "shortOffset",
  } as const;
  const parts = new Intl.DateTimeFormat("en-GB", options).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  const dateOptions: Intl.DateTimeFormatOptions =
    c.date === "long"
      ? { day: "2-digit", month: "short", weekday: "short", year: "numeric" }
      : { dateStyle: c.date === "iso" ? "short" : "medium" };
  const date = new Intl.DateTimeFormat(c.date === "iso" ? "sv-SE" : c.locale, {
    timeZone,
    ...dateOptions,
  }).format(now);
  return (
    <time className="clock" dateTime={now.toISOString()}>
      <small>
        <b>{part("timeZoneName")?.replace("GMT", "UTC")}</b>
        {timeZone.split("/").at(-1)?.replaceAll("_", " ")}
      </small>
      <strong>
        {part("hour")}:{part("minute")}
      </strong>
      <em>
        {c.seconds && String(now.getUTCSeconds()).padStart(2, "0")}
        {c.twelve && <i>{part("dayPeriod")}</i>}
      </em>
      <span>{date}</span>
    </time>
  );
}

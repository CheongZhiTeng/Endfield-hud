import { expect, it } from "vitest";
import { defaults } from "../src/hud/display";
import { parseBackup, portable } from "../src/hud/preferences";
import { initialSettings } from "../src/hud/registry";

const config = { profile: initialSettings, display: defaults };
it("portable settings round trip without transferring device files, permissions or URLs", () => {
  const original = {
    profile: { ...initialSettings, name: "Person", signature: "Hello" },
    display: {
      ...defaults,
      zoom: 120,
      sensor: "sensor" as const,
      wallpaper: new Blob(["test"], { type: "image/png" }),
    },
  };
  const json = JSON.stringify(portable(original));
  expect(json).not.toMatch(/https:|wallpaper|sensor|avatar|token/);
  expect(parseBackup(json, config)).toEqual({ ...original, display: { ...defaults, zoom: 120 } });
});
it("rejects unsupported, incomplete or unsafe backups", () => {
  const data = portable(config);
  for (const patch of [
    { version: 99 },
    { token: "private" },
    { settings: { ...data.settings, links: {} } },
    { settings: { ...data.settings, modules: [] } },
    { settings: { ...data.settings, zone: "Atlantis" } },
    { settings: { ...data.settings, trim: "url(x)" } },
    { appearance: { ...data.appearance, zoom: 121 } },
    { appearance: { ...data.appearance, sensor: "sensor" } },
    { appearance: {} },
  ])
    expect(() => parseBackup(JSON.stringify({ ...data, ...patch }), config)).toThrow();
});

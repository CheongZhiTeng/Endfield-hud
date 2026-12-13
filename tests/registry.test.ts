import { expect, it } from "vitest";
import { destination, initialSettings, visibleModules } from "../src/hud/registry";

it("limits navigation to absolute HTTPS destinations without credentials", () => {
  for (const input of [
    "http://example.org",
    "//example.org",
    "javascript:alert(0)",
    "data:text/html,test",
    "https://person:secret@example.org",
    "https://example.org\\@other.org",
    "https:///bad",
    "https://%zz",
  ]) {
    expect(destination(input)).toBeUndefined();
  }
  expect(destination(" https://fysamcs.github.io ")).toBe("https://fysamcs.github.io/");
});

it("supports an empty menu and rejects invalid registry state", () => {
  const { modules } = initialSettings;
  expect(visibleModules(modules.map((item) => ({ ...item, enabled: false })))).toEqual([]);
  expect(() => visibleModules(modules.slice(1))).toThrow();
  expect(() => visibleModules([...modules, ...modules])).toThrow();
});

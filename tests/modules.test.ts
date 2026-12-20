import { expect, it } from "vitest";
import { moduleRegistry } from "../src/hud/registry";
import { calculate } from "../src/modules/math";
import {
  columns,
  empty,
  githubLink,
  remaining,
  reminder,
  services,
  streak,
  today,
  validate,
  validFields,
} from "../src/modules/model";

it("maps all approved IDs to their report implementations", () => {
  expect(
    moduleRegistry
      .filter((m) => m.kind === "records")
      .map((m) => m.id)
      .sort(),
  ).toEqual(Object.keys(columns).sort());
  expect(
    moduleRegistry
      .filter((m) => m.kind === "link")
      .map((m) => m.id)
      .sort(),
  ).toEqual(Object.keys(services).sort());
  expect(
    moduleRegistry.filter((m) => ["qr", "calculator", "timer"].includes(m.kind)).map((m) => m.id),
  ).toEqual(["004", "092", "093"]);
});
it("uses calendar days and current streak across month, leap and timezone boundaries", () => {
  const now = new Date("2026-12-31T16:00:00Z");
  expect(today("Asia/Kuala_Lumpur", now)).toBe("2027-01-01");
  expect(today("UTC", now)).toBe("2026-12-31");
  expect(remaining("2028-03-01", "2028-02-28")).toBe(2);
  expect(streak(["2028-02-28", "2028-02-29"], "2028-03-01")).toBe(2);
  expect([-1, 0, 1, 6, 8, 30, 31].map(reminder)).toEqual([
    "Expired",
    "Today",
    "1d",
    "7d",
    "14d",
    "30d",
    "",
  ]);
});
it("rejects unknown lists, invalid dates, duplicate keys and unsafe links", () => {
  const row = { values: { title: "Study" }, key: "a", days: [], done: false, updated: 1 };
  expect(() => validate({ ...empty, lists: { "008": [row, row] } })).toThrow();
  expect(() => validate(JSON.parse('{"version":1,"lists":{"001":[]},"links":{}}'))).toThrow();
  expect(validFields("042", { title: "website", due: "2026-02-29" })).toBe(false);
  expect(validFields("050", { title: "traffic", used: "2", cap: "0" })).toBe(false);
  expect(validFields("005", { title: "x", url: "javascript:alert(1)" })).toBe(false);
  expect(
    validFields("096", {
      title: "x",
      url: "https://example.org",
      password: "secret",
    } as typeof row.values),
  ).toBe(false);
  expect(githubLink("037", "org/project", "feature/work")).toBe(
    "https://github.com/org/project/commits/feature/work/",
  );
  expect(githubLink("037", "org/project", "../edit")).toBe("");
});
it("parses arithmetic without executing source text", () => {
  expect(calculate("-(3 + 4.5) × 20% + 6 ÷ 2")).toBe(1.5);
  expect(calculate("0.1+0.2")).toBe(0.3);
  for (const bad of ["", "1/0", "2**3", "NaN", "1.2.3", "(3+4", "2;alert(1)", "x=7", "3%4"])
    expect(() => calculate(bad)).toThrow();
});

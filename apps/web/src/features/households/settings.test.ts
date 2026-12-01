import { describe, expect, it } from "vitest";
import {
  groupTimeZones,
  isSupportedTimeZone,
  listTimeZones,
  parseHouseholdSize,
  parseTimeZone,
  suggestTimeZone,
} from "./settings";

describe("parseHouseholdSize", () => {
  it.each([null, 1, 2, 20])("accepts %s", (size) => {
    expect(parseHouseholdSize(size)).toEqual({ ok: true, value: size });
  });

  it.each([0, -1, 21, 2.5, NaN, Infinity, "", "2", undefined, {}, [2]])(
    "refuses %s",
    (size) => {
      expect(parseHouseholdSize(size)).toEqual({ ok: false });
    },
  );
});

describe("parseTimeZone and isSupportedTimeZone", () => {
  it.each([
    "America/Halifax",
    "America/Argentina/Buenos_Aires",
    "America/Port-au-Prince",
    "UTC",
    // The older and newer names of one time zone.
    "Asia/Calcutta",
    "Asia/Kolkata",
  ])("accepts %s", (name) => {
    expect(isSupportedTimeZone(name)).toBe(true);
    expect(parseTimeZone(name)).toEqual({ ok: true, value: name });
  });

  it("accepts null as not set", () => {
    expect(parseTimeZone(null)).toEqual({ ok: true, value: null });
  });

  it.each([
    "Mars/Olympus",
    "",
    " ",
    " America/Halifax",
    "america/halifax",
    "posix/America/Halifax",
    // JavaScript knows these, but the database function refuses them.
    "EST",
    "+05:30",
  ])('refuses "%s"', (name) => {
    expect(isSupportedTimeZone(name)).toBe(false);
    expect(parseTimeZone(name)).toEqual({ ok: false });
  });

  it.each([undefined, 7, {}, ["UTC"]])("refuses %s", (value) => {
    expect(parseTimeZone(value)).toEqual({ ok: false });
  });
});

describe("listTimeZones", () => {
  it("includes UTC and real region names, all supported, with no duplicates", () => {
    const names = listTimeZones();
    expect(names).toContain("UTC");
    expect(names).toContain("America/Halifax");
    expect(names.filter((name) => !isSupportedTimeZone(name))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("groupTimeZones", () => {
  const names = ["Europe/Paris", "UTC", "America/Toronto", "America/Halifax"];

  it("groups by region, in order, with UTC last", () => {
    expect(groupTimeZones(names, null)).toEqual([
      { region: "America", names: ["America/Halifax", "America/Toronto"] },
      { region: "Europe", names: ["Europe/Paris"] },
      { region: "Other", names: ["UTC"] },
    ]);
  });

  it("adds the selected name if it isn't in the list", () => {
    expect(groupTimeZones(names, "Asia/Kolkata")).toContainEqual({
      region: "Asia",
      names: ["Asia/Kolkata"],
    });
  });

  it("doesn't repeat a selected name that's already there, or change its input", () => {
    const before = [...names];
    const all = groupTimeZones([...names, "UTC"], "America/Halifax").flatMap(
      (group) => group.names,
    );
    expect(all).toHaveLength(names.length);
    expect(names).toEqual(before);
  });
});

describe("suggestTimeZone", () => {
  const suggest = (
    device: string | null,
    selected: string | null,
    supported = true,
  ) => suggestTimeZone({ device, selected, supported });

  it("suggests the device's time zone when nothing, or another, is selected", () => {
    expect(suggest("America/Halifax", null)).toBe("America/Halifax");
    expect(suggest("America/Halifax", "UTC")).toBe("America/Halifax");
  });

  it("suggests nothing when it's already selected", () => {
    expect(suggest("America/Halifax", "America/Halifax")).toBeNull();
  });

  it("suggests nothing when it isn't supported", () => {
    expect(suggest("Mars/Olympus", null, false)).toBeNull();
  });

  it("suggests nothing when the device doesn't report one", () => {
    expect(suggest(null, null)).toBeNull();
    expect(suggest("", null)).toBeNull();
  });
});

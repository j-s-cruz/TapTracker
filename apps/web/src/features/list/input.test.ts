import { describe, expect, it } from "vitest";
import {
  isUuid,
  parseItemName,
  parseNote,
  parseOneOffText,
  parseQuantity,
} from "./input";

describe("parseItemName", () => {
  it("trims and collapses inner spaces", () => {
    expect(parseItemName("  Mint   tea ")).toBe("Mint tea");
  });

  it("rejects blank and over-long names", () => {
    expect(parseItemName("   ")).toBeNull();
    expect(parseItemName("a".repeat(101))).toBeNull();
    expect(parseItemName("a".repeat(100))).toHaveLength(100);
  });
});

describe("parseOneOffText", () => {
  it("allows up to 200 characters", () => {
    expect(parseOneOffText("Birthday candles")).toBe("Birthday candles");
    expect(parseOneOffText("a".repeat(201))).toBeNull();
    expect(parseOneOffText("")).toBeNull();
  });
});

describe("parseQuantity", () => {
  it.each([1, 2, 999])("accepts %d", (n) => {
    expect(parseQuantity(n)).toBe(n);
  });

  it.each([0, -1, 1000, 1.5, Number.NaN, "3"])("rejects %j", (n) => {
    expect(parseQuantity(n)).toBeNull();
  });
});

describe("parseNote", () => {
  it("trims, and treats blank as no note", () => {
    expect(parseNote("  the big jug ")).toEqual({
      ok: true,
      note: "the big jug",
    });
    expect(parseNote("   ")).toEqual({ ok: true, note: null });
  });

  it("rejects notes over 200 characters", () => {
    expect(parseNote("a".repeat(201))).toEqual({ ok: false });
  });
});

describe("isUuid", () => {
  it("accepts a uuid and rejects anything else", () => {
    expect(isUuid("00000000-0000-4000-8000-000000000001")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});

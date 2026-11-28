import { describe, expect, it } from "vitest";
import { describeKeyUse, parseKeyName } from "./keys";

describe("parseKeyName", () => {
  it("trims and collapses spaces", () => {
    expect(parseKeyName("  My   iPhone ")).toBe("My iPhone");
  });

  it("allows 1 to 50 characters", () => {
    expect(parseKeyName("   ")).toBeNull();
    expect(parseKeyName("a".repeat(50))).toHaveLength(50);
    expect(parseKeyName("a".repeat(51))).toBeNull();
  });
});

describe("describeKeyUse", () => {
  const now = Date.parse("2026-11-27T18:00:00Z");

  it("says never for an unused key", () => {
    expect(describeKeyUse(null, now)).toBe("never");
  });

  it("says today, yesterday, or days ago", () => {
    expect(describeKeyUse("2026-11-27T09:00:00Z", now)).toBe("today");
    expect(describeKeyUse("2026-11-26T12:00:00Z", now)).toBe("yesterday");
    expect(describeKeyUse("2026-11-20T18:00:00Z", now)).toBe("7 days ago");
  });
});

import { describe, expect, it } from "vitest";
import { normalizeCode, normalizeEmail, safeRedirectPath } from "./validation";

describe("normalizeEmail", () => {
  it("trims and lowercases a valid address", () => {
    expect(normalizeEmail("  Jo.Smith@Example.COM ")).toBe(
      "jo.smith@example.com",
    );
  });

  it.each(["", "   ", "no-at-sign", "a@b", "a @b.com", "a@b .com", "@b.com"])(
    "rejects %j",
    (input) => {
      expect(normalizeEmail(input)).toBeNull();
    },
  );

  it("rejects addresses longer than 254 characters", () => {
    expect(normalizeEmail(`${"a".repeat(250)}@b.com`)).toBeNull();
  });
});

describe("normalizeCode", () => {
  it("accepts six digits", () => {
    expect(normalizeCode("123456")).toBe("123456");
  });

  it("ignores spaces and dashes people type or paste", () => {
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(normalizeCode("123-456")).toBe("123456");
  });

  it.each(["", "12345", "1234567", "12345a", "abcdef"])(
    "rejects %j",
    (input) => {
      expect(normalizeCode(input)).toBeNull();
    },
  );
});

describe("safeRedirectPath", () => {
  it("keeps a path inside the app", () => {
    expect(safeRedirectPath("/items?sort=name")).toBe("/items?sort=name");
  });

  it.each([
    null,
    undefined,
    "",
    "items",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
  ])("falls back to / for %j", (input) => {
    expect(safeRedirectPath(input)).toBe("/");
  });

  it("never sends you back to the sign-in page", () => {
    expect(safeRedirectPath("/sign-in")).toBe("/");
    expect(safeRedirectPath("/sign-in?next=/")).toBe("/");
  });
});

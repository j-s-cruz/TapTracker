import { describe, expect, it } from "vitest";
import { parseListRequest } from "./request";

const KEY = "tt_" + "a".repeat(43);

describe("parseListRequest", () => {
  it("reads the key from the Bearer header and the input from the body", () => {
    expect(
      parseListRequest(`Bearer ${KEY}`, { input: "  oat   milk " }),
    ).toEqual({ ok: true, key: KEY, input: "oat milk" });
  });

  it("accepts any capitalisation of Bearer and extra spaces", () => {
    expect(parseListRequest(`bearer   ${KEY} `, { input: "Eggs" })).toEqual({
      ok: true,
      key: KEY,
      input: "Eggs",
    });
  });

  it("drops a trailing full stop from dictation", () => {
    expect(parseListRequest(`Bearer ${KEY}`, { input: "Eggs." })).toEqual({
      ok: true,
      key: KEY,
      input: "Eggs",
    });
  });

  it.each([null, "", KEY, "Basic abc", "Bearer", "Bearer   "])(
    "refuses a missing or malformed Authorization header %j with 401",
    (header) => {
      expect(parseListRequest(header, { input: "Eggs" })).toMatchObject({
        ok: false,
        status: 401,
      });
    },
  );

  it("checks the key before the body, so a bad key never learns about the input", () => {
    expect(parseListRequest(null, "not json")).toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it.each([
    undefined,
    null,
    "Eggs",
    [],
    {},
    { input: 42 },
    { input: "   " },
    { input: "." },
    { input: "a".repeat(101) },
  ])("refuses body %j with 400", (body) => {
    expect(parseListRequest(`Bearer ${KEY}`, body)).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it("allows 100 characters", () => {
    expect(
      parseListRequest(`Bearer ${KEY}`, { input: "a".repeat(100) }),
    ).toMatchObject({ ok: true });
  });
});

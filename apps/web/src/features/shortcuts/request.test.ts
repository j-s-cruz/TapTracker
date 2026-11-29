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

describe("parseListRequest with stickers (ADR 0006)", () => {
  const TAG = "Ab3xK9pQ2mZt7Lw0";

  it("reads { tagId } from the body", () => {
    expect(parseListRequest(`Bearer ${KEY}`, { tagId: TAG })).toEqual({
      ok: true,
      key: KEY,
      tagId: TAG,
    });
  });

  it("treats a sticker URL sent as input as that sticker", () => {
    expect(
      parseListRequest(`Bearer ${KEY}`, {
        input: `https://taptracker.vercel.app/t/${TAG}`,
      }),
    ).toEqual({ ok: true, key: KEY, tagId: TAG });
  });

  it("allows the sticker URL in tagId too, with spaces or a newline", () => {
    expect(
      parseListRequest(`Bearer ${KEY}`, {
        tagId: ` https://taptracker.vercel.app/t/${TAG}\n`,
      }),
    ).toEqual({ ok: true, key: KEY, tagId: TAG });
  });

  it("uses tagId when both are sent", () => {
    expect(
      parseListRequest(`Bearer ${KEY}`, { tagId: TAG, input: "eggs" }),
    ).toEqual({ ok: true, key: KEY, tagId: TAG });
  });

  it("keeps a plain item name that happens to look like an id as an item", () => {
    expect(parseListRequest(`Bearer ${KEY}`, { input: TAG })).toEqual({
      ok: true,
      key: KEY,
      input: TAG,
    });
  });

  it.each([{ tagId: "short" }, { tagId: 42 }, { tagId: "" }, { tagId: null }])(
    "refuses a bad tagId %j with 400",
    (body) => {
      expect(parseListRequest(`Bearer ${KEY}`, body)).toMatchObject({
        ok: false,
        status: 400,
      });
    },
  );

  it("checks the key before the sticker", () => {
    expect(parseListRequest(null, { tagId: TAG })).toMatchObject({
      ok: false,
      status: 401,
    });
  });
});

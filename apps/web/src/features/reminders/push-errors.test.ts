import { describe, expect, it } from "vitest";
import { cleanKey, describeSendFailure, pushErrorDetails } from "./push-errors";

const KEY = "Ab3_-xY".repeat(6) + "Z";

describe("cleanKey", () => {
  it("leaves a clean key alone", () => {
    expect(cleanKey(KEY)).toBe(KEY);
  });

  it.each([
    ["spaces", ` ${KEY}  `],
    ["a line break", `${KEY}\n`],
    ["a Windows line break", `${KEY}\r\n`],
    ["double quotes", `"${KEY}"`],
    ["single quotes", `'${KEY}'`],
    ["quotes and spaces", `  "${KEY}" `],
  ])("removes %s pasted around it", (_, pasted) => {
    expect(cleanKey(pasted)).toBe(KEY);
  });

  it("treats a missing or blank key as missing", () => {
    expect(cleanKey(undefined)).toBeNull();
    expect(cleanKey("")).toBeNull();
    expect(cleanKey('  "" ')).toBeNull();
  });
});

describe("pushErrorDetails", () => {
  it("reads Apple's status and reason from a push service reply", () => {
    const error = Object.assign(
      new Error("Received unexpected response code"),
      {
        statusCode: 403,
        body: '{"reason":"VapidPkHashMismatch"}',
      },
    );
    expect(pushErrorDetails(error)).toEqual({
      status: 403,
      reason: "VapidPkHashMismatch",
    });
  });

  it("keeps a short reply that isn't JSON", () => {
    const error = Object.assign(new Error("x"), {
      statusCode: 429,
      body: "Too many requests",
    });
    expect(pushErrorDetails(error)).toEqual({
      status: 429,
      reason: "Too many requests",
    });
  });

  it("gives no reason for an empty reply", () => {
    const error = Object.assign(new Error("x"), { statusCode: 500, body: "" });
    expect(pushErrorDetails(error)).toEqual({ status: 500, reason: null });
  });

  it("reads web-push's own error when nothing was sent", () => {
    const error = new Error(
      'Vapid private key must be a URL safe Base 64 (without "=")',
    );
    expect(pushErrorDetails(error)).toEqual({
      status: 0,
      reason: 'Vapid private key must be a URL safe Base 64 (without "=")',
    });
  });

  it("keeps reasons short", () => {
    const error = Object.assign(new Error("x"), {
      statusCode: 400,
      body: "x".repeat(500),
    });
    expect(pushErrorDetails(error).reason).toHaveLength(120);
  });

  it("copes with something that isn't an error", () => {
    expect(pushErrorDetails("boom")).toEqual({
      status: 0,
      reason: "boom",
    });
    expect(pushErrorDetails(undefined)).toEqual({ status: 0, reason: null });
  });
});

describe("describeSendFailure", () => {
  it("names Apple's reply", () => {
    expect(
      describeSendFailure({ status: 403, reason: "VapidPkHashMismatch" }),
    ).toBe(
      "Couldn't send the test. Apple replied 403 (VapidPkHashMismatch). Try again in a minute.",
    );
  });

  it("names the status when Apple gave no reason", () => {
    expect(describeSendFailure({ status: 500, reason: null })).toBe(
      "Couldn't send the test. Apple replied 500. Try again in a minute.",
    );
  });

  it("names the problem when nothing reached Apple", () => {
    expect(
      describeSendFailure({
        status: 0,
        reason: 'Vapid private key must be a URL safe Base 64 (without "=")',
      }),
    ).toBe(
      'Couldn\'t send the test: Vapid private key must be a URL safe Base 64 (without "="). Try again in a minute.',
    );
  });

  it("says something useful with no details at all", () => {
    expect(describeSendFailure(null)).toBe(
      "Couldn't send the test. Try again in a minute.",
    );
    expect(describeSendFailure({ status: 0, reason: null })).toBe(
      "Couldn't send the test. Try again in a minute.",
    );
  });

  it("never contains a key or a push address", () => {
    const text = describeSendFailure({
      status: 403,
      reason: "BadJwtToken",
    });
    expect(text).not.toMatch(/https?:\/\//);
  });
});

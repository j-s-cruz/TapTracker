import { describe, expect, it } from "vitest";
import {
  TAG_ID_LENGTH,
  generateTagId,
  isTagId,
  parseTagUrl,
  tagUrl,
} from "./tag-id";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** A random source that hands out the given bytes in order, then zeros. */
function bytesFrom(values: number[]) {
  let next = 0;
  return (buffer: Uint8Array) => {
    for (let i = 0; i < buffer.length; i++) buffer[i] = values[next++] ?? 0;
    return buffer;
  };
}

describe("generateTagId", () => {
  it("makes 16 base62 characters", () => {
    const id = generateTagId(bytesFrom([1, 2, 3]));
    expect(id).toHaveLength(TAG_ID_LENGTH);
    expect(TAG_ID_LENGTH).toBe(16);
    expect(id).toMatch(/^[0-9A-Za-z]{16}$/);
  });

  it("maps each byte onto the alphabet", () => {
    expect(generateTagId(bytesFrom([0, 10, 36, 61, 62, 123]))).toBe(
      "0Aaz0z" + "0".repeat(10),
    );
  });

  it("skips bytes of 248 and above, so every character is equally likely", () => {
    // 248..255 would favour the first 8 characters; they are thrown away.
    expect(generateTagId(bytesFrom([248, 255, 5, 250, 61]))).toBe(
      "5z" + "0".repeat(14),
    );
  });

  it("gives a different id each time with a random source", () => {
    const random = (b: Uint8Array) =>
      b.map(() => Math.floor(Math.random() * 256));
    const ids = new Set(
      Array.from({ length: 200 }, () => generateTagId(random)),
    );
    expect(ids.size).toBe(200);
    for (const id of ids) expect(isTagId(id)).toBe(true);
  });

  it("uses every character of the alphabet", () => {
    const all = Array.from({ length: 62 }, (_, i) => i);
    expect(generateTagId(bytesFrom(all.slice(0, 16)))).toBe(
      BASE62.slice(0, 16),
    );
  });
});

describe("isTagId", () => {
  it.each(["Ab3xK9pQ2mZt", "Ab3xK9pQ2mZt7Lw0", "a".repeat(32)])(
    "accepts %s",
    (id) => expect(isTagId(id)).toBe(true),
  );

  it.each([
    "",
    "short",
    "Ab3xK9pQ2mZ", // 11 characters: ADR 0001 wants 12+
    "a".repeat(33),
    "Ab3xK9pQ2mZt-",
    "Ab3xK9pQ_mZt",
    "Ab3xK9pQ mZt",
    "milk-sticker",
  ])("refuses %j", (id) => expect(isTagId(id)).toBe(false));
});

describe("parseTagUrl", () => {
  const ID = "Ab3xK9pQ2mZt7Lw0";

  it("reads the id from a sticker URL", () => {
    expect(parseTagUrl(`https://taptracker.vercel.app/t/${ID}`)).toBe(ID);
  });

  it("works on any host, so local development and a future domain work too", () => {
    expect(parseTagUrl(`http://localhost:3000/t/${ID}`)).toBe(ID);
  });

  it("allows a trailing slash and surrounding spaces or newlines", () => {
    expect(parseTagUrl(`  https://taptracker.vercel.app/t/${ID}/\n`)).toBe(ID);
  });

  it("ignores a query or fragment", () => {
    expect(parseTagUrl(`https://taptracker.vercel.app/t/${ID}?x=1#y`)).toBe(ID);
  });

  it("reads a bare /t/<id> path", () => {
    expect(parseTagUrl(`/t/${ID}`)).toBe(ID);
  });

  it.each([
    "eggs",
    "oat milk",
    ID,
    `https://taptracker.vercel.app/x/${ID}`,
    `https://taptracker.vercel.app/t/${ID}/more`,
    "https://taptracker.vercel.app/t/short",
    "https://taptracker.vercel.app/t/",
    `taptracker://t/${ID}`,
    `ftp://taptracker.vercel.app/t/${ID}`,
  ])("is null for %j", (text) => expect(parseTagUrl(text)).toBeNull());
});

describe("tagUrl", () => {
  it("builds the URL written on a sticker", () => {
    expect(tagUrl("https://taptracker.vercel.app", "Ab3xK9pQ2mZt7Lw0")).toBe(
      "https://taptracker.vercel.app/t/Ab3xK9pQ2mZt7Lw0",
    );
  });

  it("ignores a trailing slash on the origin", () => {
    expect(tagUrl("http://localhost:3000/", "Ab3xK9pQ2mZt7Lw0")).toBe(
      "http://localhost:3000/t/Ab3xK9pQ2mZt7Lw0",
    );
  });

  it("round-trips through parseTagUrl", () => {
    const id = "Zz09Zz09Zz09Zz09";
    expect(parseTagUrl(tagUrl("https://taptracker.vercel.app", id))).toBe(id);
  });
});

// Sticker IDs and the URL written on a sticker (ADR 0001, ADR 0006): `https://<domain>/t/<tagId>`,
// where tagId is random base62, never an item name. Every client parses stickers through here.

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Length of a new tag ID: 16 base62 characters, about 95 random bits. */
export const TAG_ID_LENGTH = 16;

/** Fills a buffer with random bytes and returns it, like `crypto.getRandomValues`. */
export type RandomBytes = (buffer: Uint8Array) => Uint8Array;

// 248 = 4 × 62: bytes from 248 up would make the first characters more likely, so they're skipped.
const UNBIASED_LIMIT = 248;

/**
 * A new random tag ID. Pass `crypto.getRandomValues.bind(crypto)`; the random source is a
 * parameter so this package stays free of platform APIs and the tests can be exact.
 */
export function generateTagId(random: RandomBytes): string {
  let id = "";
  while (id.length < TAG_ID_LENGTH) {
    for (const byte of random(new Uint8Array(32))) {
      if (byte >= UNBIASED_LIMIT) continue;
      id += BASE62[byte % 62];
      if (id.length === TAG_ID_LENGTH) break;
    }
  }
  return id;
}

/** A tag ID as the database accepts it: 12 to 32 base62 characters (ADR 0001 wants 12+). */
export function isTagId(text: string): boolean {
  return /^[0-9A-Za-z]{12,32}$/.test(text);
}

// Optional http(s)://host, then /t/<id>, an optional slash, and an optional query or fragment.
// A plain pattern rather than `URL`, which isn't part of the ES library this package targets.
const TAG_URL =
  /^(?:https?:\/\/[^/?#\s]+)?\/t\/([0-9A-Za-z]+)\/?(?:[?#]\S*)?$/i;

/**
 * The tag ID in a sticker URL (`https://taptracker.vercel.app/t/<tagId>`) or a bare `/t/<tagId>`
 * path, else null. Any http(s) host is accepted: the ID alone decides which sticker it is.
 */
export function parseTagUrl(text: string): string | null {
  const id = text.trim().match(TAG_URL)?.[1];
  return id && isTagId(id) ? id : null;
}

/** The URL to write on a sticker, e.g. `https://taptracker.vercel.app/t/Ab3xK9pQ2mZt7Lw0`. */
export function tagUrl(origin: string, tagId: string): string {
  return `${origin.replace(/\/+$/, "")}/t/${tagId}`;
}

// Where stickers and the shortcut point (ADR 0001): always the production site, even when the
// page is served by a local build, because that's what gets written on a sticker.
export const SITE_URL = "https://taptracker.vercel.app";
export const API_URL = `${SITE_URL}/api/list`;

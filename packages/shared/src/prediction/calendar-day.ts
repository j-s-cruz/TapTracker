// Calendar days in a household's time zone (ADR 0007). A day is a whole number counted from
// 1970-01-01, so adding or comparing days is never affected by clocks changing.

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A function that gives the calendar day of a moment in `timeZone` (an IANA name such as
 * "America/Toronto"). Throws if the time zone is unknown.
 */
export function dayCounter(timeZone: string): (at: Date) => number {
  const format = dateFormat(timeZone);
  return (at) => {
    const parts = format.formatToParts(at);
    const part = (type: "year" | "month" | "day") =>
      Number(parts.find((p) => p.type === type)?.value);
    return Date.UTC(part("year"), part("month") - 1, part("day")) / DAY_MS;
  };
}

/** A day as "YYYY-MM-DD", which also sorts in date order. */
export function formatDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Kept by time zone, because making one is slow and a page needs several per item. */
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(timeZone: string): Intl.DateTimeFormat {
  const known = dateFormats.get(timeZone);
  if (known) return known;
  const format = newDateFormat(timeZone);
  dateFormats.set(timeZone, format);
  return format;
}

function newDateFormat(timeZone: string): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
  } catch {
    throw new RangeError(`Unknown time zone: ${timeZone}`);
  }
}

// Household settings (ADR 0007): input checks and the time zone list. The database function
// update_household_settings checks everything again.

export const MAX_HOUSEHOLD_SIZE = 20;

export type HouseholdSettings = {
  /** Number of people; null when not set. */
  householdSize: number | null;
  /** An IANA name such as "America/Toronto"; null when not set (UTC is used). */
  timeZone: string | null;
};

type Parsed<T> = { ok: true; value: T } | { ok: false };

/** A whole number 1–20 (households.household_size), or null for not set. */
export function parseHouseholdSize(input: unknown): Parsed<number | null> {
  if (input === null) return { ok: true, value: null };
  return typeof input === "number" &&
    Number.isInteger(input) &&
    input >= 1 &&
    input <= MAX_HOUSEHOLD_SIZE
    ? { ok: true, value: input }
    : { ok: false };
}

/** A supported time zone (households.time_zone), or null for not set. */
export function parseTimeZone(input: unknown): Parsed<string | null> {
  if (input === null) return { ok: true, value: null };
  return typeof input === "string" && isSupportedTimeZone(input)
    ? { ok: true, value: input }
    : { ok: false };
}

/** The same pattern as update_household_settings: UTC, or a region name. */
const TIME_ZONE_PATTERN = /^(UTC|[A-Z][A-Za-z_]*(\/[A-Z][A-Za-z0-9_+-]*)+)$/;

/**
 * Whether this JavaScript engine knows the time zone and the database allows its kind of name.
 * Call it on the server, which calculates the predictions; a browser may know other names.
 */
export function isSupportedTimeZone(name: string): boolean {
  if (!TIME_ZONE_PATTERN.test(name)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The time zones to choose from, as the server knows them. Node's own list leaves out UTC. */
export function listTimeZones(): string[] {
  return [...new Set([...Intl.supportedValuesOf("timeZone"), "UTC"])].filter(
    isSupportedTimeZone,
  );
}

export type TimeZoneGroup = { region: string; names: string[] };

/**
 * Time zones by region, both in alphabetical order, with names that have no region (UTC) last.
 * `selected` is added if it's missing: a zone can have two names, and the list has only one.
 */
export function groupTimeZones(
  names: string[],
  selected: string | null,
): TimeZoneGroup[] {
  const regions = new Map<string, string[]>();
  const other: string[] = [];
  for (const name of [...new Set(selected ? [...names, selected] : names)]) {
    const slash = name.indexOf("/");
    if (slash === -1) {
      other.push(name);
      continue;
    }
    const region = name.slice(0, slash);
    regions.set(region, [...(regions.get(region) ?? []), name]);
  }

  const groups = [...regions]
    .map(([region, zones]) => ({ region, names: zones.sort() }))
    .sort((a, b) => (a.region < b.region ? -1 : 1));
  return other.length > 0
    ? [...groups, { region: "Other", names: other.sort() }]
    : groups;
}

/** The device's time zone, if it's supported and isn't already selected. */
export function suggestTimeZone({
  device,
  selected,
  supported,
}: {
  /** What the device reports; some report nothing. */
  device: string | null;
  selected: string | null;
  supported: boolean;
}): string | null {
  return device && supported && device !== selected ? device : null;
}

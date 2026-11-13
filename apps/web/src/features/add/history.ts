// Recent and Frequent lists for the Add screen (M1 task 4b), modeled on MyFitnessPal's mobile
// app: your own history shows before you type, so most adds are one tap.

export type ItemHistory = {
  itemId: string;
  name: string;
  hiddenAt: string | null;
  lastAddedAt: string | null;
  lastBoughtAt: string | null;
  timesBought90d: number;
};

/** Purchases in 90 days before an item counts as Frequent. */
export const FREQUENT_MIN_PURCHASES = 2;

function lastUsed(h: ItemHistory): number {
  return Math.max(
    h.lastAddedAt ? Date.parse(h.lastAddedAt) : 0,
    h.lastBoughtAt ? Date.parse(h.lastBoughtAt) : 0,
  );
}

/** Items you added or bought, most recent first. Hidden and never-used items are left out. */
export function buildRecent(history: ItemHistory[], limit = 30): ItemHistory[] {
  return history
    .filter((h) => !h.hiddenAt && lastUsed(h) > 0)
    .sort((a, b) => lastUsed(b) - lastUsed(a))
    .slice(0, limit);
}

/**
 * Items bought at least FREQUENT_MIN_PURCHASES times in 90 days, most-bought first; ties go
 * to the most recent purchase, then by name. Hidden items are left out.
 */
export function buildFrequent(
  history: ItemHistory[],
  limit = 30,
): ItemHistory[] {
  const bought = (h: ItemHistory) =>
    h.lastBoughtAt ? Date.parse(h.lastBoughtAt) : 0;
  return history
    .filter((h) => !h.hiddenAt && h.timesBought90d >= FREQUENT_MIN_PURCHASES)
    .sort(
      (a, b) =>
        b.timesBought90d - a.timesBought90d ||
        bought(b) - bought(a) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "bought today", "added 3 days ago", … from whichever happened last; null if neither. */
export function describeLastUsed(h: ItemHistory, now: number): string | null {
  const added = h.lastAddedAt ? Date.parse(h.lastAddedAt) : 0;
  const bought = h.lastBoughtAt ? Date.parse(h.lastBoughtAt) : 0;
  if (!added && !bought) return null;
  const verb = bought >= added ? "bought" : "added";
  const days = Math.floor((now - Math.max(added, bought)) / DAY_MS);
  if (days <= 0) return `${verb} today`;
  if (days === 1) return `${verb} yesterday`;
  return `${verb} ${days} days ago`;
}

export function describeFrequency(h: ItemHistory): string {
  return `bought ${h.timesBought90d}× in 90 days`;
}

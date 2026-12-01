// Autocomplete for the "Add item…" box. Runs in the browser on the household's items, so
// suggestions appear as you type with no server round trip.

export type ItemRef = { id: string; name: string };
export type Suggestion = ItemRef & { onList: boolean };

/** Same comparison the database uses for item names: case-insensitive, trimmed. */
export function normalizeName(text: string): string {
  return text.trim().toLowerCase();
}

/**
 * Items matching the query: names starting with it first, then names with a later word
 * starting with it ("tea" → "Mint tea"), then names containing it anywhere. Within each group,
 * items bought more often come first (`popularity`: item id → purchases), then alphabetical.
 * Items already on the list are included but marked.
 */
export function suggestItems(
  query: string,
  items: ItemRef[],
  openItemIds: ReadonlySet<string>,
  limit = 5,
  popularity: ReadonlyMap<string, number> = new Map(),
): Suggestion[] {
  const q = normalizeName(query);
  if (!q) return [];

  const ranked: { item: ItemRef; rank: number }[] = [];
  for (const item of items) {
    const name = normalizeName(item.name);
    let rank: number;
    if (name.startsWith(q)) rank = 0;
    else if (name.split(/\s+/).some((word) => word.startsWith(q))) rank = 1;
    else if (name.includes(q)) rank = 2;
    else continue;
    ranked.push({ item, rank });
  }

  return ranked
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (popularity.get(b.item.id) ?? 0) - (popularity.get(a.item.id) ?? 0) ||
        a.item.name.localeCompare(b.item.name),
    )
    .slice(0, limit)
    .map(({ item }) => ({ ...item, onList: openItemIds.has(item.id) }));
}

/** The item whose name equals `name` (ignoring case and spaces), as the database would see it. */
export function findExactItem<T extends ItemRef>(
  name: string,
  items: T[],
): T | undefined {
  const target = normalizeName(name);
  return items.find((item) => normalizeName(item.name) === target);
}

// Which items are running low (ADR 0008). The rule is in packages/shared, and the words, dates
// and order are the Items page's. It never reads the clock: the caller passes `now`.

import { isRunningLow } from "@taptracker/shared";
import {
  buildItemPredictions,
  type ItemPredictions,
  type ItemPurchases,
} from "../items/predictions";
import { normalizeName } from "../list/suggestions";

/** Something on the list now: an item, or a one-off's text. */
export type OpenEntry = { itemId: string | null; text: string | null };

export type RunningLowInput = {
  items: ItemPurchases[];
  hiddenItemIds: string[];
  openEntries: OpenEntry[];
  savedTimeZone: string | null;
  now: Date;
};

/**
 * Items that may run low soon. Leaves out hidden items and anything already on the list, either
 * as the item or as a one-off with the same name.
 */
export function buildRunningLow({
  items,
  hiddenItemIds,
  openEntries,
  savedTimeZone,
  now,
}: RunningLowInput): ItemPredictions {
  const leftOut = new Set(hiddenItemIds);
  const oneOffs = new Set<string>();
  for (const { itemId, text } of openEntries) {
    if (itemId !== null) leftOut.add(itemId);
    if (text !== null) oneOffs.add(normalizeName(text));
  }

  return buildItemPredictions({
    items: items.filter(
      ({ itemId, name }) =>
        !leftOut.has(itemId) && !oneOffs.has(normalizeName(name)),
    ),
    savedTimeZone,
    now,
    include: isRunningLow,
  });
}

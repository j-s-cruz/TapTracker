import Link from "next/link";
import type {
  ItemPrediction,
  ItemPredictions,
  TimeZoneNote,
} from "./predictions";

/**
 * Every item's prediction (ADR 0007). Rendered on the server with no client state, so coming
 * back to the page always shows what the server says now.
 */
export function ItemsView({ data }: { data: ItemPredictions }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-400">
        {/* Says which day, in case the page stays open overnight. */}
        <p>Predictions as of {data.asOf}</p>
        <TimeZoneLink note={data.timeZoneNote} />
      </div>

      {data.items.length === 0 ? (
        <p className="py-8 text-center text-zinc-500">
          No items yet. Add one to your list, and it will show up here.
        </p>
      ) : (
        <ul aria-label="Items">
          {data.items.map((item) => (
            <ItemRow key={item.itemId} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Says when the predictions use UTC, with a link to the setting. */
export function TimeZoneLink({ note }: { note: TimeZoneNote }) {
  if (note === null) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5">
      <span>
        {note === "not-set"
          ? "Using UTC."
          : "Your saved time zone isn’t supported, so this page uses UTC."}
      </span>
      <Link
        href="/settings/household"
        className="inline-flex min-h-11 items-center font-medium text-brand-ink underline underline-offset-2"
      >
        {note === "not-set" ? "Set your time zone" : "Choose another"}
      </Link>
    </p>
  );
}

function ItemRow({ item }: { item: ItemPrediction }) {
  return (
    <li className="border-b border-zinc-100 py-3 last:border-0 dark:border-zinc-800">
      <ItemDetails item={item} />
    </li>
  );
}

/** An item's name, badge and prediction, for the Items and Running low pages. */
export function ItemDetails({ item }: { item: ItemPrediction }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-base font-medium break-words">
          {item.name}
        </span>
        {item.badge && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium ${
              item.badge === "Overdue"
                ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                : "bg-brand-soft text-brand-ink"
            }`}
          >
            {item.badge}
          </span>
        )}
      </div>
      <span className="text-sm text-zinc-600 dark:text-zinc-400">
        {item.habit}
      </span>
      {item.runout && (
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {item.runout}
        </span>
      )}
    </div>
  );
}

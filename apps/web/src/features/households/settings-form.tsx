"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import {
  groupTimeZones,
  MAX_HOUSEHOLD_SIZE,
  suggestTimeZone,
  type HouseholdSettings,
} from "./settings";
import {
  checkTimeZone,
  saveHouseholdSettings,
  type SaveResult,
} from "./settings-actions";

const SIZES = Array.from({ length: MAX_HOUSEHOLD_SIZE }, (_, i) => i + 1);

/**
 * The household's number of people and time zone (ADR 0007). Both are optional and are saved
 * together. The device's time zone is only a suggestion: nothing is saved until Save.
 */
export function HouseholdSettingsForm({
  settings,
  timeZones,
}: {
  settings: HouseholdSettings;
  /** From the server, so every choice is one it supports. */
  timeZones: string[];
}) {
  // Only this visit's changes. Everything else comes from `settings`, so it stays up to date.
  const [changes, setChanges] = useState<Partial<HouseholdSettings>>({});
  const { householdSize, timeZone } = { ...settings, ...changes };
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const device = useDeviceTimeZone();
  const suggestion = suggestTimeZone({
    device,
    selected: timeZone,
    supported: useIsSupported(device, timeZones),
  });

  // Next.js hides this page when you leave it, keeping its state (Cache Components). Start each
  // visit from the saved settings: old choices here could undo another member's change.
  const visit = useRef(0);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setChanges({});
      setSaved(false);
      setError(null);
    },
    [],
  );

  /** Any change makes the last result out of date. */
  function change(next: Partial<HouseholdSettings>) {
    setSaved(false);
    setError(null);
    setChanges((current) => ({ ...current, ...next }));
  }

  function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    setError(null);
    const savedDuring = visit.current;
    startTransition(async () => {
      let result: SaveResult;
      try {
        result = await saveHouseholdSettings({ householdSize, timeZone });
      } catch {
        // Offline, or the server failed: keep the choices on the page.
        result = {
          ok: false,
          error: "Couldn't save. Check your connection and try again.",
        };
      }
      // Left the page since: don't show this result on the next visit.
      if (visit.current !== savedDuring) return;
      if (result.ok) setSaved(true);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor="household-size" className="font-semibold">
          Number of people
        </label>
        <select
          id="household-size"
          value={householdSize ?? ""}
          onChange={(event) =>
            change({
              householdSize: event.target.value
                ? Number(event.target.value)
                : null,
            })
          }
          disabled={pending}
          aria-describedby="household-size-help"
          className={selectClass}
        >
          <option value="">Not set</option>
          {SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <p id="household-size-help" className={helpClass}>
          Only used for starting estimates.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="time-zone" className="font-semibold">
          Time zone
        </label>
        <select
          id="time-zone"
          value={timeZone ?? ""}
          onChange={(event) => change({ timeZone: event.target.value || null })}
          disabled={pending}
          aria-describedby="time-zone-help"
          className={selectClass}
        >
          <option value="">Not set (using UTC)</option>
          {groupTimeZones(timeZones, timeZone).map((group) => (
            <optgroup key={group.region} label={group.region}>
              {group.names.map((name) => (
                <option key={name} value={name}>
                  {label(name)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p id="time-zone-help" className={helpClass}>
          Decides which day a purchase counts on.
        </p>
        {suggestion && (
          <div className="flex items-center justify-between gap-3">
            <p className={`min-w-0 break-words ${helpClass}`}>
              This device uses {label(suggestion)}.
            </p>
            <button
              type="button"
              onClick={() => change({ timeZone: suggestion })}
              disabled={pending}
              aria-label={`Use ${label(suggestion)}`}
              className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-brand-ink active:bg-zinc-100 disabled:opacity-60 dark:active:bg-zinc-800"
            >
              Use this
            </button>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="min-h-12 rounded-2xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save"}
      </button>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {/* Always there, so screen readers announce "Saved" when it appears. */}
      <p role="status" className="text-sm font-medium text-brand-ink">
        {saved && "Saved ✓"}
      </p>
    </form>
  );
}

function label(timeZone: string): string {
  return timeZone.replaceAll("_", " ");
}

const neverChanges = () => () => {};

/** The device's time zone once the page has loaded; null before that, or if it has none. */
function useDeviceTimeZone(): string | null {
  return useSyncExternalStore(
    neverChanges,
    // Typed as a string, but a device can report nothing.
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    () => null,
  );
}

/** Whether the server supports the device's time zone. Asks only if it isn't in the list. */
function useIsSupported(device: string | null, timeZones: string[]): boolean {
  const listed = device !== null && timeZones.includes(device);
  const [checked, setChecked] = useState<string | null>(null);

  useEffect(() => {
    if (device === null || listed) return;
    let current = true;
    checkTimeZone(device)
      .then((supported) => {
        if (current && supported) setChecked(device);
      })
      .catch(() => {
        // No suggestion, then: the list still works.
      });
    return () => {
      current = false;
    };
  }, [device, listed]);

  return listed || (device !== null && checked === device);
}

const selectClass =
  "min-h-12 w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900";
const helpClass = "text-sm text-zinc-600 dark:text-zinc-400";

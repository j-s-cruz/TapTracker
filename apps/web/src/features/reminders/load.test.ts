import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { loadRunningLow, loadRunningLowData } from "./load";

// These use the real Supabase client with a small fake API behind it, so they check the
// requests it really sends. The signed-in user belongs to households A and B, so RLS would
// return rows from both: the queries themselves must choose A, the older one.

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const id = (n: number) => String(n).padStart(6, "0");

const households: Row[] = [
  { id: "B", time_zone: "America/Vancouver", created_at: "2026-02-01" },
  { id: "A", time_zone: "America/Toronto", created_at: "2026-01-01" },
];

const history = (household: string, n: number): Row => ({
  household_id: household,
  item_id: id(n),
  name: `Item ${n}`,
  recent_purchases: ["2026-11-30T12:00:00+00:00"],
});

function matches(row: Row, column: string, filter: string): boolean {
  const value = row[column];
  if (filter === "is.null") return value === null;
  if (filter === "not.is.null") return value !== null;
  if (filter.startsWith("eq.")) return value === filter.slice(3);
  if (filter.startsWith("gt.")) return String(value) > filter.slice(3);
  throw new Error(`The fake API doesn't know the filter ${column}=${filter}`);
}

/** A client whose API returns at most `maxRows` rows, and fails for the table in `failing`. */
function fakeClient(
  tables: Tables,
  {
    maxRows = 1000,
    failing,
    failFrom = 1,
  }: { maxRows?: number; failing?: string; failFrom?: number } = {},
) {
  const requests: { table: string; params: URLSearchParams }[] = [];

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);
    const table = url.pathname.split("/").at(-1) ?? "";
    const params = url.searchParams;
    requests.push({ table, params });

    const calls = requests.filter((r) => r.table === table).length;
    if (table === failing && calls >= failFrom) {
      return Response.json({ message: "it broke" }, { status: 400 });
    }

    const [column = "", direction] = (params.get("order") ?? "").split(".");
    const found = (tables[table] ?? [])
      .filter((row) =>
        [...params].every(
          ([key, value]) =>
            ["select", "order", "limit"].includes(key) ||
            matches(row, key, value),
        ),
      )
      .sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1));
    if (direction === "desc") found.reverse();

    const limit = Math.min(maxRows, Number(params.get("limit") ?? maxRows));
    const page = found.slice(0, limit);
    const total = headers.get("Prefer")?.includes("count=exact")
      ? found.length
      : "*";
    const one = headers.get("Accept")?.includes("vnd.pgrst.object");
    return Response.json(one ? page[0] : page, {
      headers: { "Content-Range": `0-${page.length - 1}/${total}` },
    });
  };

  const supabase = createClient<Database>("http://localhost", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fakeFetch },
  });
  return { supabase, requests };
}

const tables: Tables = {
  households,
  item_purchase_history: [history("A", 1), history("A", 2), history("B", 3)],
  items: [
    { household_id: "A", id: id(1), hidden_at: null },
    { household_id: "A", id: id(2), hidden_at: "2026-11-30" },
    { household_id: "B", id: id(3), hidden_at: "2026-11-30" },
  ],
  list_entries: [
    {
      household_id: "A",
      id: id(1),
      item_id: id(1),
      text: null,
      checked_off_at: null,
    },
    {
      household_id: "A",
      id: id(2),
      item_id: null,
      text: "Candles",
      checked_off_at: null,
    },
    {
      household_id: "A",
      id: id(3),
      item_id: id(2),
      text: null,
      checked_off_at: "2026-11-30",
    },
    {
      household_id: "B",
      id: id(4),
      item_id: id(3),
      text: null,
      checked_off_at: null,
    },
  ],
};

describe("loadRunningLowData", () => {
  it("loads only the user's oldest household, even if they belong to two", async () => {
    const { supabase, requests } = fakeClient(tables);
    expect(await loadRunningLowData(supabase)).toEqual({
      householdId: "A",
      savedTimeZone: "America/Toronto",
      items: [1, 2].map((n) => ({
        itemId: id(n),
        name: `Item ${n}`,
        purchases: ["2026-11-30T12:00:00+00:00"],
      })),
      hiddenItemIds: [id(2)],
      openEntries: [
        { itemId: id(1), text: null },
        { itemId: null, text: "Candles" },
      ],
    });

    for (const { table, params } of requests) {
      if (table === "households") continue;
      expect(params.get("household_id"), table).toBe("eq.A");
    }
  });

  it("returns null for a user with no household, and asks for nothing else", async () => {
    const { supabase, requests } = fakeClient({ ...tables, households: [] });
    expect(await loadRunningLowData(supabase)).toBeNull();
    expect(requests.map((r) => r.table)).toEqual(["households"]);
  });

  it("loads every row past the API's row limit, still from one household", async () => {
    const numbers = Array.from({ length: 25 }, (_, i) => i + 1);
    const both = (row: (household: string, n: number) => Row) =>
      numbers.flatMap((n) => [row("A", n), row("B", n + 100)]);
    const { supabase, requests } = fakeClient(
      {
        households,
        item_purchase_history: both(history),
        items: both((household, n) => ({
          household_id: household,
          id: id(n),
          hidden_at: "2026-11-30",
        })),
        list_entries: both((household, n) => ({
          household_id: household,
          id: id(n),
          item_id: id(n),
          text: null,
          checked_off_at: null,
        })),
      },
      { maxRows: 10 },
    );

    const ids = numbers.map(id);
    const data = await loadRunningLowData(supabase);
    expect(data?.items.map((i) => i.itemId)).toEqual(ids);
    expect(data?.hiddenItemIds).toEqual(ids);
    expect(data?.openEntries.map((e) => e.itemId)).toEqual(ids);

    for (const table of ["item_purchase_history", "items", "list_entries"]) {
      const pages = requests.filter((r) => r.table === table);
      expect(pages, table).toHaveLength(3);
      for (const { params } of pages) {
        expect(params.get("household_id"), table).toBe("eq.A");
      }
    }
  });

  it.each([
    { failing: "households", message: "Couldn't load your household" },
    { failing: "item_purchase_history", message: "Couldn't load your items" },
    { failing: "items", message: "Couldn't load your hidden items" },
    { failing: "list_entries", message: "Couldn't load your list" },
  ])(
    "fails, rather than seem to find nothing, when $failing can't be read",
    async ({ failing, message }) => {
      const { supabase } = fakeClient(tables, { failing });
      await expect(loadRunningLowData(supabase)).rejects.toThrow(
        `${message}: it broke`,
      );
    },
  );

  it.each(["item_purchase_history", "items", "list_entries"])(
    "fails, rather than use only some rows, when a later page of %s can't be read",
    async (failing) => {
      const many: Tables = {
        ...tables,
        item_purchase_history: [1, 2, 3].map((n) => history("A", n)),
        items: [1, 2, 3].map((n) => ({
          household_id: "A",
          id: id(n),
          hidden_at: "2026-11-30",
        })),
        list_entries: [1, 2, 3].map((n) => ({
          household_id: "A",
          id: id(n),
          item_id: id(n),
          text: null,
          checked_off_at: null,
        })),
      };
      const { supabase } = fakeClient(many, {
        maxRows: 2,
        failing,
        failFrom: 2,
      });
      await expect(loadRunningLowData(supabase)).rejects.toThrow("it broke");
    },
  );
});

describe("loadRunningLow", () => {
  afterEach(() => vi.restoreAllMocks());

  const now = new Date("2026-12-01T18:00:00Z");

  it("gives the items running low, and their household for adding them", async () => {
    const { supabase } = fakeClient({
      ...tables,
      item_purchase_history: [
        {
          ...history("A", 4),
          recent_purchases: [18, 23, 28].map((d) => `2026-11-${d}T17:00:00Z`),
        },
      ],
    });
    expect(await loadRunningLow(supabase, now)).toEqual({
      kind: "ready",
      data: {
        householdId: "A",
        asOf: "Dec 1",
        timeZoneNote: null,
        items: [
          {
            itemId: id(4),
            name: "Item 4",
            habit: "Learning: about every 5 days",
            runout: "May run out around Dec 3",
            badge: null,
          },
        ],
      },
    });
  });

  it("says when there's no household", async () => {
    const { supabase } = fakeClient({ ...tables, households: [] });
    expect(await loadRunningLow(supabase, now)).toEqual({
      kind: "no-household",
    });
  });

  it.each(["households", "item_purchase_history", "items", "list_entries"])(
    "says it failed, not that nothing is running low, when %s can't be read",
    async (failing) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const { supabase } = fakeClient(tables, { failing });
      expect(await loadRunningLow(supabase, now)).toEqual({ kind: "failed" });
      expect(log).toHaveBeenCalledOnce();
    },
  );
});

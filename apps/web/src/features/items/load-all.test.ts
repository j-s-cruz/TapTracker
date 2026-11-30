import { describe, expect, it } from "vitest";
import { loadAllRows, type Page } from "./load-all";

type Row = { id: string };

const row = (n: number): Row => ({ id: String(n).padStart(6, "0") });
const rows = (count: number) =>
  Array.from({ length: count }, (_, i) => row((i + 1) * 10));
const idOf = (r: Row) => r.id;

/** An API that returns at most `limit` rows after an id, like PostgREST. */
function api(
  initial: Row[],
  {
    limit = 1000,
    between,
  }: { limit?: number; between?: (t: Row[]) => Row[] } = {},
) {
  let table = initial;
  const calls: (string | null)[] = [];
  const fetchPage = async (after: string | null): Promise<Page<Row>> => {
    if (calls.length === 1 && between) table = between(table);
    calls.push(after);
    const sorted = [...table].sort((a, b) => (a.id < b.id ? -1 : 1));
    return {
      rows: sorted
        .filter((r) => after === null || r.id > after)
        .slice(0, limit),
      // Like the real query, only the first request asks for the total.
      total: after === null ? table.length : null,
    };
  };
  return { fetchPage, calls };
}

const expectNoRepeats = (loaded: Row[]) =>
  expect(new Set(loaded.map(idOf)).size).toBe(loaded.length);

describe("loadAllRows", () => {
  it.each([
    { count: 0, requests: 1 },
    { count: 1, requests: 1 },
    { count: 999, requests: 1 },
    { count: 1000, requests: 1 },
    { count: 1001, requests: 2 },
    { count: 2500, requests: 3 },
  ])(
    "loads all $count rows in $requests request(s)",
    async ({ count, requests }) => {
      const { fetchPage, calls } = api(rows(count));
      const loaded = await loadAllRows(fetchPage, idOf);
      expect(loaded).toEqual(rows(count));
      expectNoRepeats(loaded);
      expect(calls).toHaveLength(requests);
    },
  );

  it.each([{ limit: 1 }, { limit: 7 }, { limit: 100 }])(
    "loads everything when the limit is $limit",
    async ({ limit }) => {
      const { fetchPage } = api(rows(250), { limit });
      const loaded = await loadAllRows(fetchPage, idOf);
      expect(loaded).toEqual(rows(250));
      expectNoRepeats(loaded);
    },
  );

  it("still loads every original row when rows are added while loading", async () => {
    // Two full pages; 5 new rows land in the second, pushing 5 originals to a third.
    const added = [1001, 1002, 1003, 1004, 1005].map((n) => row(n * 10 + 5));
    const { fetchPage } = api(rows(2000), {
      between: (table) => [...table, ...added],
    });
    const loaded = await loadAllRows(fetchPage, idOf);
    expect(loaded).toEqual(expect.arrayContaining(rows(2000)));
    expect(loaded).toHaveLength(2005);
    expectNoRepeats(loaded);
  });

  it("finishes when rows are removed while loading", async () => {
    const remaining = rows(1000);
    const { fetchPage, calls } = api(rows(1500), { between: () => remaining });
    const loaded = await loadAllRows(fetchPage, idOf);
    expect(loaded).toEqual(remaining);
    expect(calls).toHaveLength(2);
  });

  it("skips no one when an already loaded row is removed", async () => {
    const { fetchPage } = api(rows(1500), {
      between: (table) => table.filter((r) => r.id !== row(50).id),
    });
    const loaded = await loadAllRows(fetchPage, idOf);
    expect(loaded).toEqual(rows(1500));
    expectNoRepeats(loaded);
  });

  it("fails, rather than return some rows, when any request fails", async () => {
    const { fetchPage } = api(rows(1500));
    await expect(
      loadAllRows(async (after) => {
        if (after !== null) throw new Error("second page failed");
        return fetchPage(after);
      }, idOf),
    ).rejects.toThrow("second page failed");
    await expect(
      loadAllRows<Row>(async () => {
        throw new Error("first page failed");
      }, idOf),
    ).rejects.toThrow("first page failed");
  });

  it("fails when the total is missing, as it can't tell if rows are missing", async () => {
    await expect(
      loadAllRows(async () => ({ rows: rows(3), total: null }), idOf),
    ).rejects.toThrow("total");
  });

  it("fails instead of looping forever if a page repeats", async () => {
    await expect(
      loadAllRows(async () => ({ rows: rows(10), total: 50 }), idOf),
    ).rejects.toThrow("order");
  });
});

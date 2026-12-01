// Loading every row from the API, which returns only so many at a time (max_rows, 1,000
// locally). Without this, a household's items past the limit would silently be missing.

export type Page<Row> = {
  rows: Row[];
  /** How many rows there are in all. Only needed on the first page. */
  total: number | null;
};

/**
 * Load every row, a page at a time. `fetchPage` returns the rows after an id, in id order, up
 * to the API's limit, which doesn't need to be known. Throws rather than return only some.
 */
export async function loadAllRows<Row>(
  fetchPage: (after: string | null) => Promise<Page<Row>>,
  idOf: (row: Row) => string,
): Promise<Row[]> {
  const first = await fetchPage(null);
  if (first.total === null) {
    throw new Error("The first page didn't include the total");
  }
  const all = [...first.rows];
  if (all.length >= first.total) return all;

  // The first page was cut off, so its size is the limit, and a smaller page is the last one.
  // Stopping at the total instead could miss rows if others were added while loading.
  const limit = all.length;
  let last = all.at(-1);
  while (last !== undefined) {
    const after = idOf(last);
    const { rows } = await fetchPage(after);
    const next = rows[0];
    if (next !== undefined && idOf(next) <= after) {
      throw new Error("Pages came back out of order");
    }
    all.push(...rows);
    last = rows.length < limit ? undefined : rows.at(-1);
  }
  return all;
}

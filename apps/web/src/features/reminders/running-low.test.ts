import { describe, expect, it } from "vitest";
import { buildItemPredictions } from "../items/predictions";
import { buildRunningLow, type RunningLowInput } from "./running-low";

const NOW = new Date("2026-12-01T18:00:00Z");

const daysAgo = (n: number) =>
  new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString();

const item = (name: string, ...boughtDaysAgo: number[]) => ({
  itemId: `id-${name}`,
  name,
  purchases: boughtDaysAgo.map(daysAgo),
});

/** Bought every 5 days, the last time 5 days ago: may run out today. */
const dueToday = (name: string) => item(name, 5, 10, 15);

const build = (input: Partial<RunningLowInput>) =>
  buildRunningLow({
    items: [],
    hiddenItemIds: [],
    openEntries: [],
    savedTimeZone: "UTC",
    now: NOW,
    ...input,
  });

const names = (input: Partial<RunningLowInput>) =>
  build(input).items.map((i) => i.name);

describe("buildRunningLow", () => {
  it("uses the Items page's wording and order, for items running low only", () => {
    const items = [
      item("Milk", 3, 8, 13), // may run out on Dec 3
      item("Salt", 1, 31, 61), // not soon
      item("Eggs", 11, 20, 29, 38, 47), // expected on Nov 29
      item("Old rice", 20, 25, 30), // too overdue
      item("Jam", 5, 10), // one gap
      item("Tea", 5),
      item("Never"),
    ];
    const result = build({ items });
    expect(result).toEqual({
      asOf: "Dec 1",
      timeZoneNote: null,
      items: [
        {
          itemId: "id-Eggs",
          name: "Eggs",
          habit: "Usually bought every 9 days",
          runout: "Expected to run out around Nov 29",
          badge: "Overdue",
        },
        {
          itemId: "id-Milk",
          name: "Milk",
          habit: "Learning: about every 5 days",
          runout: "May run out around Dec 3",
          badge: null,
        },
      ],
    });

    const onItemsPage = buildItemPredictions({
      items,
      savedTimeZone: "UTC",
      now: NOW,
    }).items;
    expect(onItemsPage).toHaveLength(items.length);
    for (const low of result.items) expect(onItemsPage).toContainEqual(low);
  });

  it("leaves out hidden items", () => {
    expect(
      names({
        items: [dueToday("Milk"), dueToday("Eggs")],
        hiddenItemIds: ["id-Milk"],
      }),
    ).toEqual(["Eggs"]);
  });

  it("leaves out items on the list", () => {
    expect(
      names({
        items: [dueToday("Milk"), dueToday("Eggs")],
        openEntries: [{ itemId: "id-Milk", text: null }],
      }),
    ).toEqual(["Eggs"]);
  });

  it("leaves out items on the list as a one-off with the same name", () => {
    const items = [dueToday("Milk"), dueToday("Oat milk"), dueToday(" Eggs ")];
    expect(
      names({
        items,
        openEntries: [
          { itemId: null, text: "  mILK " },
          { itemId: null, text: "eggs" },
        ],
      }),
    ).toEqual(["Oat milk"]);
  });

  it("keeps an item whose name only looks like an entry's", () => {
    expect(
      names({
        items: [dueToday("Vitamin B."), dueToday("Milk")],
        openEntries: [
          { itemId: null, text: "Vitamin B" },
          { itemId: null, text: "Milk 2%" },
        ],
      }),
    ).toEqual(["Milk", "Vitamin B."]);
  });

  it("uses the household's day to decide", () => {
    // 11:30 pm on Nov 30 in Toronto, already Dec 1 in UTC. In both, the next one is Dec 3.
    const at = (savedTimeZone: string | null) =>
      build({
        items: [
          {
            itemId: "milk",
            name: "Milk",
            purchases: [18, 23, 28].map((d) => `2026-11-${d}T17:00:00Z`),
          },
        ],
        savedTimeZone,
        now: new Date("2026-12-01T04:30:00Z"),
      });
    expect(at("America/Toronto")).toMatchObject({ asOf: "Nov 30", items: [] });
    expect(at("UTC").items).toHaveLength(1);
  });

  it.each([
    { saved: null, note: "not-set" },
    { saved: "Mars/Olympus", note: "unsupported" },
  ])(
    "uses UTC, and says so, when the time zone is $saved",
    ({ saved, note }) => {
      const result = build({ items: [dueToday("Milk")], savedTimeZone: saved });
      expect(result.timeZoneNote).toBe(note);
      expect(result.items).toHaveLength(1);
    },
  );

  it("says the day even when nothing is running low", () => {
    expect(build({})).toEqual({ asOf: "Dec 1", timeZoneNote: null, items: [] });
  });
});

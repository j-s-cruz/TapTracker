import { describe, expect, it } from "vitest";
import {
  buildFrequent,
  buildRecent,
  describeFrequency,
  describeLastUsed,
  type ItemHistory,
} from "./history";

function item(over: Partial<ItemHistory> & { name: string }): ItemHistory {
  return {
    itemId: over.name.toLowerCase(),
    hiddenAt: null,
    lastAddedAt: null,
    lastBoughtAt: null,
    timesBought90d: 0,
    ...over,
  };
}

const history: ItemHistory[] = [
  item({
    name: "Milk",
    lastBoughtAt: "2026-11-10T10:00:00Z",
    timesBought90d: 5,
  }),
  item({
    name: "Eggs",
    lastAddedAt: "2026-11-12T09:00:00Z",
    lastBoughtAt: "2026-11-01T10:00:00Z",
    timesBought90d: 2,
  }),
  item({
    name: "Coffee",
    lastBoughtAt: "2026-11-11T10:00:00Z",
    timesBought90d: 2,
  }),
  item({
    name: "Bananas",
    lastAddedAt: "2026-11-05T10:00:00Z",
    timesBought90d: 1,
  }),
  item({ name: "Saffron" }),
  item({
    name: "Old cereal",
    hiddenAt: "2026-11-01T00:00:00Z",
    lastBoughtAt: "2026-11-12T10:00:00Z",
    timesBought90d: 9,
  }),
];

describe("buildRecent", () => {
  it("lists used items by their latest add or purchase, newest first", () => {
    expect(buildRecent(history).map((h) => h.name)).toEqual([
      "Eggs",
      "Coffee",
      "Milk",
      "Bananas",
    ]);
  });

  it("leaves out hidden items and items never used", () => {
    const names = buildRecent(history).map((h) => h.name);
    expect(names).not.toContain("Old cereal");
    expect(names).not.toContain("Saffron");
  });

  it("respects the limit", () => {
    expect(buildRecent(history, 2)).toHaveLength(2);
  });
});

describe("buildFrequent", () => {
  it("lists items bought at least twice, most-bought first, ties by latest purchase", () => {
    expect(buildFrequent(history).map((h) => h.name)).toEqual([
      "Milk",
      "Coffee",
      "Eggs",
    ]);
  });

  it("leaves out hidden items however often they were bought", () => {
    expect(buildFrequent(history).map((h) => h.name)).not.toContain(
      "Old cereal",
    );
  });
});

describe("row descriptions", () => {
  const now = Date.parse("2026-11-12T18:00:00Z");

  it("describes the latest use in days", () => {
    expect(
      describeLastUsed(
        item({ name: "Milk", lastBoughtAt: "2026-11-12T08:00:00Z" }),
        now,
      ),
    ).toBe("bought today");
    expect(
      describeLastUsed(
        item({ name: "Milk", lastBoughtAt: "2026-11-11T08:00:00Z" }),
        now,
      ),
    ).toBe("bought yesterday");
    expect(
      describeLastUsed(
        item({
          name: "Eggs",
          lastAddedAt: "2026-11-09T08:00:00Z",
          lastBoughtAt: "2026-11-01T08:00:00Z",
        }),
        now,
      ),
    ).toBe("added 3 days ago");
    expect(describeLastUsed(item({ name: "Saffron" }), now)).toBeNull();
  });

  it("describes purchases in 90 days", () => {
    expect(describeFrequency(item({ name: "Milk", timesBought90d: 5 }))).toBe(
      "bought 5× in 90 days",
    );
  });
});

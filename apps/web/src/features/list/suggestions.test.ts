import { describe, expect, it } from "vitest";
import { findExactItem, suggestItems } from "./suggestions";

const items = [
  { id: "1", name: "Milk (2%)" },
  { id: "2", name: "Mint tea" },
  { id: "3", name: "Almond milk" },
  { id: "4", name: "Eggs" },
  { id: "5", name: "Microwave popcorn" },
];

describe("suggestItems", () => {
  it("returns nothing for an empty or blank query", () => {
    expect(suggestItems("", items, new Set())).toEqual([]);
    expect(suggestItems("   ", items, new Set())).toEqual([]);
  });

  it("ranks names that start with the query first, then word starts, then anywhere", () => {
    expect(suggestItems("mi", items, new Set()).map((s) => s.name)).toEqual([
      "Microwave popcorn",
      "Milk (2%)",
      "Mint tea",
      "Almond milk",
    ]);
  });

  it("matches a later word", () => {
    expect(suggestItems("tea", items, new Set()).map((s) => s.name)).toEqual([
      "Mint tea",
    ]);
  });

  it("ignores case and surrounding spaces", () => {
    expect(suggestItems("  EGG ", items, new Set()).map((s) => s.name)).toEqual(
      ["Eggs"],
    );
  });

  it("marks items already on the list", () => {
    const result = suggestItems("milk", items, new Set(["1"]));
    expect(result).toEqual([
      { id: "1", name: "Milk (2%)", onList: true },
      { id: "3", name: "Almond milk", onList: false },
    ]);
  });

  it("breaks ties within a match group by how often each item is bought", () => {
    const popularity = new Map([
      ["2", 9], // Mint tea
      ["1", 3], // Milk (2%)
    ]);
    expect(
      suggestItems("mi", items, new Set(), 5, popularity).map((s) => s.name),
    ).toEqual(["Mint tea", "Milk (2%)", "Microwave popcorn", "Almond milk"]);
  });

  it("returns at most the limit", () => {
    expect(suggestItems("m", items, new Set(), 2)).toHaveLength(2);
  });
});

describe("findExactItem", () => {
  it("finds the item with the same name, ignoring case and spaces", () => {
    expect(findExactItem("  mint TEA ", items)?.id).toBe("2");
  });

  it("returns undefined when only part of a name matches", () => {
    expect(findExactItem("mint", items)).toBeUndefined();
  });
});

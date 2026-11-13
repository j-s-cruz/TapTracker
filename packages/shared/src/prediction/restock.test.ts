import { describe, expect, it } from "vitest";
import { predictRestock } from "./restock";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));

describe("predictRestock", () => {
  it("uses the prior when there is no purchase history", () => {
    const result = predictRestock({ purchases: [day(0)], priorDays: 7 });
    expect(result.intervalDays).toBe(7);
    expect(result.runoutAt).toEqual(day(7));
    expect(result.confidence).toBe("prior");
  });

  it("moves toward the user's own rhythm as history builds up", () => {
    // Bought every 10 days, prior says 7.
    const purchases = [day(0), day(10), day(20), day(30), day(40)];
    const result = predictRestock({ purchases, priorDays: 7 });
    expect(result.intervalDays).toBeGreaterThan(9);
    expect(result.intervalDays).toBeLessThanOrEqual(10);
    expect(result.runoutAt.getTime()).toBeGreaterThan(day(49).getTime());
    expect(result.confidence).toBe("history");
  });

  it("weights recent intervals more than old ones", () => {
    // Used to buy every 14 days, now every 5.
    const purchases = [day(0), day(14), day(28), day(33), day(38), day(43)];
    const result = predictRestock({ purchases, priorDays: 14 });
    expect(result.intervalDays).toBeLessThan(10);
  });

  it("caps the interval at shelf life", () => {
    const purchases = [day(0), day(20), day(40)];
    const result = predictRestock({
      purchases,
      priorDays: 20,
      shelfLifeDays: 7,
    });
    expect(result.intervalDays).toBe(7);
  });

  it("ignores purchase order and duplicate taps on the same day", () => {
    const purchases = [day(20), day(0), day(10), day(10)];
    const result = predictRestock({ purchases, priorDays: 10 });
    expect(result.intervalDays).toBe(10);
    expect(result.runoutAt).toEqual(day(30));
  });

  it("rejects an empty purchase list", () => {
    expect(() => predictRestock({ purchases: [], priorDays: 7 })).toThrow();
  });
});

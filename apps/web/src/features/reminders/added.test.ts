import { describe, expect, it } from "vitest";
import {
  ADDED_TAG,
  describeAdded,
  parseAddedClaim,
  runAddedNotifications,
} from "./added";
import { REMINDER_NOTIFICATION, type Device, type Notification } from "./push";

const KEY = "B".repeat(87);
const AUTH = "a".repeat(22);
const device = (n: string) => ({
  subscription_id: `sub-${n}`,
  endpoint: `https://web.push.apple.com/Q${n}`,
  p256dh: KEY,
  auth: AUTH,
});

describe("describeAdded", () => {
  it("names one item", () => {
    expect(describeAdded(["Milk"]).body).toBe("Milk was added to your list.");
  });

  it("names two items", () => {
    expect(describeAdded(["Milk", "Eggs"]).body).toBe(
      "Milk and Eggs were added to your list.",
    );
  });

  it("names the first two of more, and counts the rest", () => {
    expect(describeAdded(["Milk", "Eggs", "Bread"]).body).toBe(
      "Milk, Eggs and 1 more were added to your list.",
    );
    expect(describeAdded(["Milk", "Eggs", "Bread", "Tea", "Rice"]).body).toBe(
      "Milk, Eggs and 3 more were added to your list.",
    );
  });

  it("names each item once", () => {
    expect(describeAdded(["Milk", "milk ", "Eggs"]).body).toBe(
      "Milk and Eggs were added to your list.",
    );
  });

  it("shortens long one-offs", () => {
    const body = describeAdded(["x".repeat(200)]).body;
    expect(body).toBe(`${"x".repeat(39)}… was added to your list.`);
  });

  it("opens the list, and doesn't replace a morning reminder", () => {
    const n = describeAdded(["Milk"]);
    expect(n.title).toBe("TapTracker");
    expect(n.url).toBe("/");
    expect(n.tag).toBe(ADDED_TAG);
    expect(n.tag).not.toBe(REMINDER_NOTIFICATION.tag);
  });

  it("stays far below the 4 KB push limit, whatever is added", () => {
    const names = Array.from(
      { length: 500 },
      (_, i) => `${i}${"é".repeat(199)}`,
    );
    expect(
      new TextEncoder().encode(JSON.stringify(describeAdded(names))).length,
    ).toBeLessThan(1024);
  });
});

describe("parseAddedClaim", () => {
  it("reads each device and its names", () => {
    expect(
      parseAddedClaim([{ ...device("1"), names: ["Milk", "Eggs"] }]),
    ).toEqual([
      {
        device: {
          id: "sub-1",
          endpoint: "https://web.push.apple.com/Q1",
          p256dh: KEY,
          auth: AUTH,
        },
        names: ["Milk", "Eggs"],
      },
    ]);
  });

  it("reads an empty claim", () => {
    expect(parseAddedClaim([])).toEqual([]);
  });

  it("refuses anything else", () => {
    expect(() => parseAddedClaim(null)).toThrow();
    expect(() =>
      parseAddedClaim([{ ...device("1"), names: "Milk" }]),
    ).toThrow();
    expect(() =>
      parseAddedClaim([
        { ...device("1"), endpoint: "https://evil.example/x", names: ["Milk"] },
      ]),
    ).toThrow();
  });
});

describe("runAddedNotifications", () => {
  it("sends each device its own names, and counts what happened", async () => {
    const sent: [string, Notification][] = [];
    const statuses: Record<string, number> = {
      "sub-1": 201,
      "sub-2": 410,
      "sub-3": 500,
    };
    const summary = await runAddedNotifications({
      claim: async () => [
        { ...device("1"), names: ["Milk"] },
        { ...device("2"), names: ["Eggs", "Tea"] },
        { ...device("3"), names: ["Rice"] },
      ],
      send: async (d: Device, n: Notification) => {
        sent.push([d.id, n]);
        return statuses[d.id] ?? 0;
      },
    });
    expect(sent.map(([id, n]) => [id, n.body])).toEqual([
      ["sub-1", "Milk was added to your list."],
      ["sub-2", "Eggs and Tea were added to your list."],
      ["sub-3", "Rice was added to your list."],
    ]);
    expect(summary).toEqual({ devices: 3, sent: 1, gone: 1, failed: 1 });
  });

  it("sends nothing when nothing was claimed", async () => {
    let sends = 0;
    const summary = await runAddedNotifications({
      claim: async () => [],
      send: async () => {
        sends += 1;
        return 201;
      },
    });
    expect(sends).toBe(0);
    expect(summary).toEqual({ devices: 0, sent: 0, gone: 0, failed: 0 });
  });

  it("skips a device with no names", async () => {
    let sends = 0;
    await runAddedNotifications({
      claim: async () => [{ ...device("1"), names: [] }],
      send: async () => {
        sends += 1;
        return 201;
      },
    });
    expect(sends).toBe(0);
  });
});

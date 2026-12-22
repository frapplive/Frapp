import { describe, expect, it } from "vitest";
import {
  bidArrivedCounts,
  bidHouseCounts,
  bidNightCounts,
  classChannelId,
} from "./bid-house";

/** Two members: one from an earlier class, one from the bid's own. */
const HOUSE = {
  classes: [{ id: "f26", name: "Fall 2026" }],
  members: [
    {
      id: "m1",
      initials: "AV",
      avatar_url: null,
      pledge_class_id: "s27",
      joined_at: "2027-02-08T00:00:00.000Z",
    },
    {
      id: "m2",
      initials: "MH",
      avatar_url: "https://cdn.test/mh.png",
      pledge_class_id: "f26",
      joined_at: "2026-09-01T00:00:00.000Z",
    },
  ],
  invited_pending: 0,
};
const SPRING = { id: "s27", name: "Spring 2027" };

describe("the bid's house", () => {
  const bid = { house: HOUSE, class: SPRING, class_yes: 2, class_out: 3 };

  it("counts a yes who already moved in once, and keeps a window for you", () => {
    // Two members, one of them one of the two yeses; three bids out, yours
    // among them.
    expect(bidHouseCounts(bid)).toEqual({ home: 3, total: 6, yours: "seat" });
  });

  it("counts invites still waiting as not home yet", () => {
    const house = { ...HOUSE, invited_pending: 4 };
    expect(bidHouseCounts({ ...bid, house })).toMatchObject({
      home: 3,
      total: 10,
    });
  });

  it("has nothing to count without the house", () => {
    expect(bidHouseCounts({ ...bid, house: null })).toBeNull();
    expect(bidArrivedCounts({ ...bid, house: null })).toBeNull();
  });

  it("moves you in once you said yes, with the answer's count", () => {
    // Two said yes of five: the member, and you. Three are still out.
    expect(
      bidArrivedCounts(
        { house: HOUSE, class: SPRING, class_yes: 1, class_out: 4 },
        { class_yes: 2, class_size: 5 },
      ),
    ).toEqual({ home: 3, total: 6, yours: "home" });
  });

  it("keeps the total as it was when you say yes", () => {
    const before = bidHouseCounts(bid)!;
    const after = bidArrivedCounts(bid)!;
    expect(after.total).toBe(before.total);
    expect(after.home).toBe(before.home + 1);
  });

  it("rings bid night's yeses, and the newest alone as it comes in", () => {
    const night = { house: HOUSE, class: SPRING, yes: 3, out: 2 };
    expect(bidNightCounts(night, true)).toEqual({
      home: 4,
      total: 6,
      yours: null,
      arrived: 1,
    });
    expect(bidNightCounts(night, false).arrived).toBe(3);
  });
});

describe("the class's channel", () => {
  const channels = [
    { id: "c1", name: "general", is_default: true },
    { id: "c2", name: "spring-2027" },
  ];

  it("takes the id the yes answered", () => {
    expect(classChannelId(channels, "Spring 2027", "c9")).toBe("c9");
  });

  it("finds it by name without one, else the chapter's default channel", () => {
    expect(classChannelId(channels, "Spring 2027")).toBe("c2");
    expect(classChannelId(channels, "Fall 2027")).toBe("c1");
    expect(classChannelId(undefined, "Spring 2027")).toBeNull();
  });
});

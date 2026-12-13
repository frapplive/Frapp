import { describe, expect, it } from "vitest";
import { layoutHouse } from "@repo/hooks/house-layout";
import { house } from "@repo/theme/tokens";
import {
  bidHouseInput,
  bidNightInput,
  classChannelName,
  isBidOut,
} from "./bid-house";
import { classChannelPath } from "./bid-welcome";

/** The bid's floor of the house (Cutover 4.3, #6561). */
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
  it("puts the bid's class on the ground floor with the yeses, the bids out and your seat", () => {
    const input = bidHouseInput({
      house: HOUSE,
      class: SPRING,
      class_yes: 2,
      class_out: 3,
    });
    const layout = layoutHouse(input, house);
    const ground = layout.floors[layout.floors.length - 1]!;
    expect(ground.label).toBe("Spring 2027");
    const kinds = ground.rooms.map((room) =>
      room.resident && isBidOut(room.resident) ? "out" : room.kind,
    );
    // Your seat by the door, the two yeses (one a member, one not yet), and
    // the two bids out besides yours.
    expect(kinds.filter((kind) => kind === "mine")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "lit")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "out")).toHaveLength(2);
  });

  it("draws the outline with your seat when there is no house", () => {
    const input = bidHouseInput({
      house: null,
      class: SPRING,
      class_yes: 0,
      class_out: 1,
    });
    expect(input.viewer).toEqual({ seatClassId: null });
  });

  it("draws bid night with no name and no face, and rings the newest yes", () => {
    const input = bidNightInput(
      { house: HOUSE, class: SPRING, yes: 3, out: 2 },
      true,
    );
    expect(input.residents.every((room) => room.name === null)).toBe(true);
    expect(input.residents.every((room) => room.photo === null)).toBe(true);
    const layout = layoutHouse(input, house);
    expect(layout.rooms.filter((room) => room.ringed)).toHaveLength(1);
    const still = layoutHouse(
      bidNightInput({ house: HOUSE, class: SPRING, yes: 3, out: 2 }, false),
      house,
    );
    expect(still.rooms.filter((room) => room.ringed)).toHaveLength(0);
  });
});

describe("the class's channel", () => {
  it("names it as the API does, and finds it in the channel list", () => {
    expect(classChannelName("Spring 2027")).toBe("spring-2027");
    expect(classChannelName("  ")).toBe("new-class");
    const channels = [
      { id: "c1", name: "general", is_default: true },
      { id: "c2", name: "spring-2027" },
    ];
    expect(classChannelPath(channels, "Spring 2027")).toBe("/chat?channel=c2");
    expect(classChannelPath(channels, "Fall 2027")).toBe("/chat?channel=c1");
    expect(classChannelPath(undefined, "Spring 2027")).toBe("/chat");
  });
});

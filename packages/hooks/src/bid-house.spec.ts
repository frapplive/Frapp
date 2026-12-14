import { describe, expect, it } from "vitest";
import {
  bidArrivedInput,
  bidHouseInput,
  bidNightInput,
  classChannelId,
} from "./bid-house";
import { layoutHouse, type HouseGeometry } from "./house-layout";

/** The `house` tokens' geometry, as `@repo/theme/tokens` writes it. */
const house: HouseGeometry = {
  room: 32,
  roomGap: 5,
  bodyPad: 12,
  floorWidthMin: 5,
  roofHeight: 84,
  roofOverhang: 14,
  chimneyWidth: 20,
  chimneyHeight: 34,
  gable: 40,
  labelGap: 10,
  labelWidth: 80,
};

/** The bid's floor of the house (Cutover 4.3, #6561), one for both apps. */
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

const kindsOn = (rooms: ReturnType<typeof layoutHouse>["rooms"]) =>
  rooms.map((room) => (room.resident?.waiting ? "out" : room.kind));

describe("the bid's house", () => {
  it("puts the bid's class on the ground floor with the yeses, the bids out dashed and your seat", () => {
    const input = bidHouseInput({
      house: HOUSE,
      class: SPRING,
      class_yes: 2,
      class_out: 3,
    });
    const layout = layoutHouse(input, house);
    const ground = layout.floors[layout.floors.length - 1]!;
    expect(ground.label).toBe("Spring 2027");
    const kinds = kindsOn(ground.rooms);
    // Your seat by the door, the two yeses (one a member, one not yet), and
    // the two bids out besides yours, on the class's own floor.
    expect(kinds.filter((kind) => kind === "mine")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "lit")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "out")).toHaveLength(2);
    // None of them is an invite waiting on the unlabelled floor.
    expect(layout.rooms.filter((room) => room.kind === "dark")).toHaveLength(0);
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

  it("puts your face in your room once you said yes, with the answer's count", () => {
    const input = bidArrivedInput(
      { house: HOUSE, class: SPRING, class_yes: 1, class_out: 4 },
      { name: "Leo Park", photo: null, userId: "u1" },
      { class_yes: 2, class_size: 5 },
      new Date("2027-02-10T00:00:00Z"),
    );
    const layout = layoutHouse(input, house);
    const ground = layout.floors[layout.floors.length - 1]!;
    const kinds = kindsOn(ground.rooms);
    expect(kinds.filter((kind) => kind === "mine")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "out")).toHaveLength(3);
    const mine = layout.rooms.find((room) => room.kind === "mine");
    expect(mine?.resident?.name).toBe("Leo Park");
  });

  it("draws bid night with no name and no face, and rings the newest yes", () => {
    const input = bidNightInput(
      { house: HOUSE, class: SPRING, yes: 3, out: 2 },
      true,
    );
    expect(input.residents.every((room) => room.name === null)).toBe(true);
    expect(input.residents.every((room) => room.photo === null)).toBe(true);
    expect(input.residents.filter((room) => room.waiting)).toHaveLength(2);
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

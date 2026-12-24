import { contrastRatio, parseHex } from "@repo/color";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { describe, expect, it } from "vitest";
import {
  BARE_ROOM,
  chapterOnTheStreet,
  houseAtSignIn,
  pingOf,
  roomBeingStarted,
  roomOfAChapter,
  roomThatIsReady,
  WALL_FRAMES,
  yourFrame,
} from "./start-house";

const KTG = {
  accent: "#9d2235",
  name: " Kappa Tau Gamma ",
  school: "Cyprus-Rhodes",
};
const CASEY = { first: "Casey", last: "Rowe", photo: null };

describe("signing in at a house", () => {
  const at = { stage: "ways", code: "", wrongCodes: 0 } as const;

  it("stands across the street for the ways in, and at the door for the rest", () => {
    expect(houseAtSignIn(FRAPP_HOUSE, at).place).toBe("street");
    for (const stage of ["email", "password", "code"] as const) {
      expect(houseAtSignIn(FRAPP_HOUSE, { ...at, stage }).place).toBe("porch");
    }
  });

  it("puts lights over the door only for a code, one for each digit in", () => {
    expect(houseAtSignIn(FRAPP_HOUSE, { ...at, stage: "email" }).digits).toBe(
      null,
    );
    const code = { ...at, stage: "code", code: "123" } as const;
    expect(houseAtSignIn(FRAPP_HOUSE, code).digits).toBe(3);
    expect(houseAtSignIn(FRAPP_HOUSE, { ...code, code: "" }).digits).toBe(0);
  });

  it("is the house it is given, a chapter's as well as Frapp's", () => {
    const house = chapterOnTheStreet(KTG);
    expect(houseAtSignIn(house, at)).toMatchObject({
      accent: "#9d2235",
      letters: house.letters,
      knocks: 0,
    });
  });
});

describe("a chapter's house", () => {
  it("carries its own letters, or its initials where it has none", () => {
    expect(chapterOnTheStreet(KTG, "ΚΤΓ").letters).toBe("ΚΤΓ");
    expect(chapterOnTheStreet(KTG).letters).toBe("KT");
    expect(chapterOnTheStreet({ name: "" }).letters).toBeNull();
  });

  it("is Frapp's gold until it has a colour", () => {
    expect(chapterOnTheStreet({ name: "Delta Nu" }).accent).toBe(
      FRAPP_HOUSE.accent,
    );
  });
});

describe("a room being put together", () => {
  it("gains what the chapter has, and never loses a thing on the way", () => {
    const rooms = [0, 1, 2, 3].map((has) => roomBeingStarted(KTG, { has }));
    expect(rooms[0]!.things).toEqual([]);
    rooms.slice(1).forEach((room, index) => {
      const before = rooms[index]!.things;
      expect(room.things.length).toBeGreaterThan(before.length);
      expect(room.things.slice(0, before.length)).toEqual(before);
    });
  });

  it("lights up as it goes, and is brightest once it is ready", () => {
    const lights = [
      BARE_ROOM,
      roomBeingStarted(KTG, { coloured: true }),
      roomOfAChapter(KTG),
      roomThatIsReady(KTG, null),
    ].map(({ light }) => light);
    expect([...lights].sort((a, b) => a - b)).toEqual(lights);
    expect(new Set(lights).size).toBe(lights.length);
  });

  it("has a plaque only when there is something to say on it", () => {
    expect(roomBeingStarted(KTG).plaque).toBeNull();
    expect(
      roomBeingStarted({ ...KTG, designation: "Epsilon Chi" }).plaque,
    ).toEqual({ title: "Epsilon Chi", line: "" });
    expect(roomBeingStarted({ ...KTG, foundedYear: 1957 }).plaque).toEqual({
      title: "",
      line: "Est. 1957",
    });
  });

  it("puts the name up as typed, without the spaces round it", () => {
    expect(roomBeingStarted(KTG).name).toBe("Kappa Tau Gamma");
  });
});

describe("a chapter already on Frapp", () => {
  it("hangs a photo first, and no more people than it has frames", () => {
    const people = Array.from({ length: WALL_FRAMES + 3 }, (_, index) => ({
      id: String(index),
      initials: "AB",
      photo: index >= WALL_FRAMES ? `photo-${index}` : null,
    }));
    const wall = roomOfAChapter(KTG, { people }).people;
    expect(wall).toHaveLength(WALL_FRAMES);
    expect(wall.slice(0, 3).every(({ photo }) => photo)).toBe(true);
  });

  it("turns every light on once you are in it", () => {
    expect(roomOfAChapter(KTG, { isIn: true }).light).toBe(1);
    expect(roomOfAChapter(KTG).light).toBeLessThan(1);
  });
});

it("draws your frame from your name as it is typed", () => {
  expect(yourFrame(CASEY).initials).toBe("CR");
  expect(yourFrame({ ...CASEY, last: " " }).initials).toBe("C");
  expect(yourFrame(CASEY, true).waiting).toBe(true);
});

describe("your own ping", () => {
  // The dark under the words, as `start-house.ts` has it.
  const under = parseHex("#241c18")!;

  it("reads on the room, whatever the chapter's colour", () => {
    for (const accent of ["#000000", "#0b1f4d", "#9d2235", "#efb63b", "#fff"]) {
      const { ink } = pingOf(accent);
      expect(contrastRatio(parseHex(ink)!, under)).toBeGreaterThanOrEqual(5.5);
    }
  });

  it("is the chapter's own colour where that can already be read", () => {
    expect(pingOf("#efb63b").ink).toBe("#efb63b");
  });

  it("is Frapp's gold for something that isn't a colour", () => {
    expect(pingOf("red")).toEqual(pingOf(FRAPP_HOUSE.accent));
  });
});

import { describe, expect, it } from "vitest";
import {
  drawHouse,
  HOUSE_PLACES,
  HOUSE_RING,
  HOUSE_SIZE,
  HOUSE_STATES,
  houseLabel,
  houseMarkInk,
  houseSvg,
  houseWindows,
  seatCounts,
  YOUR_WINDOW,
  type HouseBox,
  type HouseCounts,
} from "./house";

const chapter = (home: number, over: Partial<HouseCounts> = {}) => ({
  home,
  total: home,
  yours: "home" as const,
  ...over,
});

const apart = (a: HouseBox, b: HouseBox) =>
  a.x + a.width <= b.x ||
  b.x + b.width <= a.x ||
  a.y + a.height <= b.y ||
  b.y + b.height <= a.y;

/** A window with its ring round it: the most room it ever takes. */
const ringed = ({ x, y, width, height }: HouseBox): HouseBox => ({
  x: x - HOUSE_RING.side,
  y: y - HOUSE_RING.top,
  width: width + HOUSE_RING.side * 2,
  height: height + HOUSE_RING.top + HOUSE_RING.bottom,
});

describe("the house's places", () => {
  const { windows, columns, door, pediment, mark, walls } = HOUSE_PLACES;

  it("keeps every part clear of every other, rings included", () => {
    const parts: [string, HouseBox][] = [
      ...windows.map((glass, place): [string, HouseBox] => [
        `window ${place}`,
        ringed(glass),
      ]),
      ...columns.map((box, i): [string, HouseBox] => [`column ${i}`, box]),
      ["door", door],
    ];
    const touching = parts.flatMap(([name, box], i) =>
      parts
        .slice(i + 1)
        .filter(([, other]) => !apart(box, other))
        .map(([other]) => `${name} and ${other}`),
    );
    expect(touching).toEqual([]);
  });

  it("keeps the windows clear of the porch roof, and the mark inside it", () => {
    for (const glass of windows)
      expect(apart(ringed(glass), pediment)).toBe(true);
    expect(mark.x).toBeGreaterThan(pediment.x);
    expect(mark.y).toBeGreaterThan(pediment.y);
    expect(mark.y + mark.height).toBeLessThan(pediment.y + pediment.height);
  });

  it("keeps every window below the roof inside the walls", () => {
    for (const glass of windows.slice(2).map(ringed)) {
      expect(glass.x).toBeGreaterThan(walls.x);
      expect(glass.x + glass.width).toBeLessThan(walls.x + walls.width);
      expect(glass.y + glass.height).toBeLessThan(walls.y + walls.height);
    }
  });
});

describe("the windows a chapter lights", () => {
  it("never draws a different house for a bigger chapter", () => {
    const house = (home: number) =>
      drawHouse("lit", chapter(home)).layers.find(({ key }) => key === "house");
    expect(house(80)).toEqual(house(1));
  });

  it("lights more as more of the chapter is home, and all when everyone is", () => {
    const lit = (home: number, total = home) =>
      houseWindows("lit", chapter(home, { total })).lit.length;
    expect(lit(1)).toBe(1);
    expect(lit(8)).toBe(8);
    expect(lit(15)).toBe(15);
    expect(lit(80)).toBe(15);
    expect(lit(30, 47)).toBe(10);
    // One still out keeps one window dark.
    expect(lit(79, 80)).toBe(14);
    expect(lit(0, 12)).toBe(0);
  });

  it("lights yours first of all, so it is lit in the smallest chapter", () => {
    expect(houseWindows("lit", chapter(1)).lit).toEqual([YOUR_WINDOW]);
  });

  it("keeps your window dark and ringed until you join", () => {
    const { lit, ringed: rings } = houseWindows(
      "lit",
      chapter(80, { total: 81, yours: "seat" }),
    );
    expect(lit).not.toContain(YOUR_WINDOW);
    expect(lit).toHaveLength(14);
    expect(rings).toEqual([YOUR_WINDOW]);
  });

  it("lights yours last when you arrive", () => {
    const { lit, ringed: rings } = houseWindows("arriving", chapter(20));
    expect(lit.at(-1)).toBe(YOUR_WINDOW);
    expect(new Set(lit).size).toBe(lit.length);
    expect(rings).toEqual([YOUR_WINDOW]);
  });

  it("turns on your window and no other when you join, and never one off", () => {
    for (let total = 1; total <= 80; total++)
      for (let home = 0; home < total; home++) {
        const before = houseWindows(
          "lit",
          chapter(home, { total, yours: "seat" }),
        );
        const after = houseWindows("lit", chapter(home + 1, { total }));
        expect([...after.lit].sort()).toEqual(
          [...before.lit, YOUR_WINDOW].sort(),
        );
      }
  });

  it("rings every new member, and never yours", () => {
    const rings = (arrived: number, home = 40) =>
      houseWindows("newFaces", chapter(home, { arrived })).ringed;
    expect(rings(0)).toEqual([]);
    expect(rings(5)).toHaveLength(5);
    expect(rings(30)).toHaveLength(14);
    expect(rings(30)).not.toContain(YOUR_WINDOW);
    expect(rings(3, 1)).toEqual([]);
  });

  it("leaves a greyed and an empty house dark, and lights all of Frapp's own", () => {
    expect(houseWindows("greyed", chapter(40)).lit).toEqual([]);
    expect(houseWindows("empty", null).lit).toEqual([]);
    expect(houseWindows("lit", null).lit).toEqual([]);
    expect(houseWindows("lightsOn", null).lit).toHaveLength(15);
  });
});

describe("seatCounts", () => {
  const house = (members: number, invited_pending: number) => ({
    classes: [],
    members: Array.from({ length: members }, (_, i) => ({
      id: `m-${i}`,
      initials: "AB",
      avatar_url: null,
      pledge_class_id: null,
      joined_at: "2026-01-01T00:00:00.000Z",
    })),
    invited_pending,
  });

  it("keeps a window for whoever has the invite", () => {
    expect(seatCounts(house(30, 17))).toEqual({
      home: 30,
      total: 47,
      yours: "seat",
    });
  });

  it("counts them even when no invite is waiting, so joining never makes 31 of 30", () => {
    expect(seatCounts(house(30, 0))).toMatchObject({ home: 30, total: 31 });
  });
});

describe("the lights coming on", () => {
  const delays = (drawing: ReturnType<typeof drawHouse>) =>
    Object.fromEntries(
      drawing.layers.map(({ key, motion }) => [key, motion?.delay ?? null]),
    );

  it("brings yours on after everyone else's when you arrive", () => {
    const at = delays(drawHouse("arriving", chapter(20)));
    const others = Object.entries(at)
      .filter(([key]) => key.startsWith("window-") && key !== "window-14")
      .map(([, delay]) => delay!);
    expect(at["window-14"]).toBeGreaterThan(Math.max(...others));
    expect(at["ring-14"]).toBeGreaterThan(at["window-14"]!);
  });

  const moving = (drawing: ReturnType<typeof drawHouse>) =>
    drawing.layers
      .filter(({ motion }) => motion !== null)
      .map(({ key }) => key)
      .sort();

  it("moves only you when you join a house already lit", () => {
    const seat = chapter(20, { total: 21, yours: "seat" });
    const before = houseWindows("lit", seat);
    const after = drawHouse("arriving", chapter(21), before);
    expect(moving(after)).toEqual(["window-14"]);
  });

  it("holds still when the same house is drawn again", () => {
    const counts = chapter(20, { arrived: 2 });
    const before = houseWindows("newFaces", counts);
    expect(moving(drawHouse("newFaces", counts, before))).toEqual([]);
    expect(drawHouse("newFaces", counts, before).duration).toBe(0);
  });

  it("brings on a new member's light, though every window was lit", () => {
    const before = houseWindows("lit", chapter(40));
    const after = drawHouse("newFaces", chapter(41, { arrived: 1 }), before);
    const [ring] = houseWindows("newFaces", chapter(41, { arrived: 1 })).ringed;
    expect(moving(after)).toEqual([`ring-${ring}`, `window-${ring}`].sort());
  });

  it("starts the light on the path with the first window", () => {
    // A chapter of one: yours is the only light, so it can't come before it.
    const at = delays(drawHouse("arriving", chapter(1)));
    expect(at["door-light"]).toBe(at["window-14"]);
  });
});

describe("the house as a picture", () => {
  it("names every gradient it paints with, in every state", () => {
    for (const state of HOUSE_STATES) {
      const svg = houseSvg(drawHouse(state, chapter(20)), "#cfb87c");
      const made = [...svg.matchAll(/Gradient id="([^"]+)"/g)].map((m) => m[1]);
      for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g))
        expect(made).toContain(id);
      expect(svg).not.toContain("accent");
      expect(svg).not.toContain("NaN");
      expect(svg).toContain(`viewBox="0 0 ${HOUSE_SIZE.width} `);
    }
  });

  it("takes the colour out of a greyed house", () => {
    expect(houseSvg(drawHouse("greyed", chapter(20)), "#cfb87c")).not.toContain(
      "#cfb87c",
    );
  });

  it("keeps a colour from closing its attribute", () => {
    expect(houseSvg(drawHouse("lit", chapter(3)), '"><b')).not.toContain("<b");
  });
});

it("says how many are home, and nothing it doesn't know", () => {
  expect(houseLabel("lit", chapter(30, { total: 47 }))).toBe(
    "The chapter's house: 30 of 47 are home",
  );
  expect(houseLabel("lightsOn", null)).toBe("A house with every light on");
  expect(houseLabel("greyed", chapter(30))).toBe("A house with its lights off");
  expect(houseLabel("lit", null)).toBe("A house with its lights off");
});

it("letters the mark in whichever ink reads better on the chapter's colour", () => {
  expect(houseMarkInk("#1D2F6F")).toBe("#f5f5f5");
  expect(houseMarkInk("#7c5cff")).toBe("#f5f5f5");
  expect(houseMarkInk("#F2C14E")).toBe("#292109");
  expect(houseMarkInk("nope")).toBeNull();
});

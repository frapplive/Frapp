import { describe, expect, it } from "vitest";
import {
  dropPlace,
  edgeScroll,
  foldedHeight,
  groupsOf,
  heldOffset,
  landingRange,
  NO_EDGE,
  placeOf,
  scrollRange,
  showGroupBy,
  slideOf,
  type DragRow,
} from "./drag-list.model";

// Three rows, the middle one two lines tall, 4 points apart.
const ROWS = [
  { y: 0, h: 44 },
  { y: 48, h: 64 },
  { y: 116, h: 44 },
];

describe("a held row", () => {
  const dropAt = (held: number, dy: number) => dropPlace(ROWS, [], held, dy);
  const slide = (held: number, to: number, index: number) =>
    slideOf(ROWS, [], held, to, index);

  it("stays put until its middle passes a neighbour's", () => {
    expect(dropAt(0, 0)).toBe(0);
    // The first row's middle (22) has to pass the second's (80).
    expect(dropAt(0, 50)).toBe(0);
    expect(dropAt(0, 60)).toBe(1);
    expect(dropAt(0, 200)).toBe(2);
  });

  it("goes up as far as the rows it passes", () => {
    expect(dropAt(2, -60)).toBe(1);
    expect(dropAt(2, -200)).toBe(0);
  });

  it("stays where it is when it can't be measured", () => {
    expect(dropPlace([], [], 1, 100)).toBe(1);
  });

  it("slides the rows it passes by its own height and gap", () => {
    // The first row held over the third: the two below it go up 48.
    expect(slide(0, 2, 1)).toBe(-48);
    expect(slide(0, 2, 2)).toBe(-48);
    expect(slide(0, 2, 0)).toBe(0);
    // The last held over the first: the two above go down 48.
    expect(slide(2, 0, 0)).toBe(48);
    expect(slide(2, 0, 1)).toBe(48);
    // And no row outside them.
    expect(slide(0, 1, 2)).toBe(0);
  });

  it("follows the pointer past the list's ends", () => {
    expect(heldOffset(ROWS, [], 2, 900)).toBe(900);
    expect(landingRange(ROWS, [], 0)).toEqual({ first: 0, last: 116 });
  });
});

/**
 * A heading 30 tall over rows 20 tall, as the chat list draws them:
 *
 *   0 Channels (stays)   30 general
 *  50 Hangout            80 food     100 rides
 * 120 Trips             (empty)
 * 150 Cabinet           180 cabinet  200 agenda  220 minutes
 * 240 System (stays)    270 log
 */
const LIST: (DragRow & { h: number })[] = [
  { key: "channels", head: "stays", h: 30 },
  { key: "general", h: 20 },
  { key: "hangout", head: "moves", h: 30 },
  { key: "food", h: 20 },
  { key: "rides", h: 20 },
  { key: "trips", head: "moves", h: 30 },
  { key: "cabinet", head: "moves", h: 30 },
  { key: "cabinet-chat", h: 20 },
  { key: "agenda", h: 20 },
  { key: "minutes", h: 20 },
  { key: "system", head: "stays", h: 30 },
  { key: "log", h: 20 },
];
const BOXES = LIST.reduce<{ y: number; h: number }[]>((boxes, { h }) => {
  const last = boxes.at(-1);
  return [...boxes, { y: last ? last.y + last.h : 0, h }];
}, []);
const GROUPS = groupsOf(LIST);
const at = (key: string) => LIST.findIndex((row) => row.key === key);

describe("a held group", () => {
  const dropAt = (key: string, dy: number) =>
    dropPlace(BOXES, GROUPS, at(key), dy);
  /** Each row's top while `held` is over `to`, the held group folded. */
  const tops = (held: string, to: number) =>
    Object.fromEntries(
      LIST.map((row, index) => [
        row.key,
        BOXES[index]!.y + slideOf(BOXES, GROUPS, at(held), to, index),
      ]),
    );

  it("is a heading and the rows under it", () => {
    expect(GROUPS.map(({ head, last }) => [head, last])).toEqual([
      [0, 1],
      [2, 4],
      [5, 5],
      [6, 9],
      [10, 11],
    ]);
    expect(groupsOf([{ key: "a" }, { key: "b" }])).toEqual([]);
  });

  it("has its place among the groups that move", () => {
    expect(
      ["hangout", "trips", "cabinet"].map((key) => placeOf(GROUPS, at(key))),
    ).toEqual([0, 1, 2]);
    // A row, or a heading that stays, is counted as a row.
    expect(placeOf(GROUPS, at("food"))).toBe(3);
    expect(placeOf(GROUPS, at("system"))).toBe(10);
  });

  it("lands at the place nearest its heading", () => {
    expect(dropAt("cabinet", 0)).toBe(2);
    // Its places are 50, 120 and 150: halfway to the next is where it turns.
    expect(dropAt("cabinet", -14)).toBe(2);
    expect(dropAt("cabinet", -16)).toBe(1);
    expect(dropAt("cabinet", -64)).toBe(1);
    expect(dropAt("cabinet", -66)).toBe(0);
    // Down, past a group's own height rather than one row's.
    expect(dropAt("hangout", 20)).toBe(1);
    expect(dropAt("hangout", 90)).toBe(2);
  });

  it("closes the list over its rows, and opens its heading's height where it would land", () => {
    expect(tops("cabinet", 2)).toMatchObject({
      hangout: 50,
      rides: 100,
      trips: 120,
      cabinet: 150,
      // Its three rows are folded away.
      system: 180,
      log: 210,
    });
    expect(tops("cabinet", 0)).toMatchObject({
      channels: 0,
      general: 30,
      cabinet: 50,
      hangout: 80,
      food: 110,
      trips: 150,
      system: 180,
    });
    expect(tops("hangout", 2)).toMatchObject({
      trips: 50,
      cabinet: 80,
      minutes: 150,
      hangout: 170,
      system: 200,
    });
  });

  it("carries its own rows to where it would land, so they open there", () => {
    expect(tops("cabinet", 0)).toMatchObject({
      "cabinet-chat": 80,
      agenda: 100,
      minutes: 120,
    });
    expect(foldedHeight(BOXES, GROUPS[3]!)).toBe(60);
  });

  it("stops under the groups that stay", () => {
    expect(heldOffset(BOXES, GROUPS, at("cabinet"), -400)).toBe(-100);
    expect(heldOffset(BOXES, GROUPS, at("cabinet"), 400)).toBe(0);
    expect(heldOffset(BOXES, GROUPS, at("hangout"), 400)).toBe(120);
  });
});

describe("how far a held row can scroll its list", () => {
  it("is past the first place, to what stays over it", () => {
    // general, the last row under Channels, and down to where Cabinet is now.
    expect(scrollRange(BOXES, GROUPS, at("trips"))).toEqual({
      top: 30,
      bottom: 240,
    });
  });

  it("is the whole list for a row that can go anywhere in it", () => {
    expect(scrollRange(ROWS, [], 0)).toEqual({ top: 0, bottom: 160 });
  });
});

describe("a group just dropped", () => {
  const view = { top: 100, bottom: 500 };
  const show = (top: number, bottom: number) =>
    showGroupBy({ top, bottom }, view);

  it("leaves the list where it is while all of it shows", () => {
    expect(show(200, 400)).toBe(0);
  });

  it("scrolls down until its last row shows, and no further than its heading", () => {
    expect(show(400, 600)).toBe(108);
    expect(show(400, 1200)).toBe(300);
  });

  it("scrolls up to a heading past the top", () => {
    expect(show(80, 300)).toBe(-28);
  });
});

describe("holding a row at the edge of what shows", () => {
  const view = { top: 100, bottom: 500 };
  const reach = { top: -300, bottom: 900 };
  const scroll = (
    now: Partial<{ at: number; from: number; reach: typeof reach }>,
    edge = { up: true, down: true, ms: 1000 },
  ) => edgeScroll(edge, 16, { at: 300, from: 300, view, reach, ...now }).by;

  it("scrolls toward the edge it is held at, faster the nearer", () => {
    expect(scroll({})).toBe(0);
    expect(scroll({ at: 490 })).toBeGreaterThan(scroll({ at: 460 }));
    expect(scroll({ at: 460 })).toBeGreaterThan(0);
    expect(scroll({ at: 110 })).toBeLessThan(0);
    // Past the edge is as fast as it goes.
    expect(scroll({ at: 800 })).toBe(scroll({ at: 500 }));
  });

  it("gets going over half a second", () => {
    const first = edgeScroll({ up: true, down: true, ms: 0 }, 16, {
      at: 490,
      from: 300,
      view,
      reach,
    });
    expect(first.by).toBeLessThan(scroll({ at: 490 }) / 10);
    expect(first.edge.ms).toBe(16);
  });

  it("waits, for a row picked up there, until it is taken toward the edge", () => {
    const picked = { from: 480, at: 480 };
    expect(scroll(picked, NO_EDGE)).toBe(0);
    expect(scroll({ from: 480, at: 495 }, NO_EDGE)).toBe(0);
    expect(scroll({ from: 470, at: 495 }, NO_EDGE)).toBeGreaterThan(0);
    // Or until it has been away from it.
    const away = edgeScroll(NO_EDGE, 16, {
      at: 300,
      from: 480,
      view,
      reach,
    }).edge;
    expect(scroll(picked, { ...away, ms: 1000 })).toBeGreaterThan(0);
  });

  it("stops where there is nowhere further to land", () => {
    expect(scroll({ at: 490, reach: { top: 0, bottom: 480 } })).toBe(0);
    expect(scroll({ at: 490, reach: { top: 0, bottom: 495 } })).toBe(3);
    expect(scroll({ at: 110, reach: { top: 120, bottom: 900 } })).toBe(0);
  });
});

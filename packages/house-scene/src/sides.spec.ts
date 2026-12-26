import { describe, expect, it } from "vitest";
import { aim, inSight } from "./camera";
import { Stage } from "./draw/stage";
import {
  type Aside,
  GALLERY,
  LETTERED,
  MIDDLE,
  ROOM,
  SEAT,
  STANDING,
  TRIM,
  WINDOWS,
  YOU,
  onSideWall,
} from "./room/place";
import { CAPITAL, FELT, NAME, fitPennant } from "./room/wall";
import { DUSK } from "./stands";
import { SceneState } from "./state";
import { LIGHTS } from "./street/door-lights";
import { COLUMNS } from "./street/front";
import { STREET, lit } from "./street/garden";
import { BUTTON, moonOver } from "./street/sky";
import type { HouseRoom } from "./view";

type Screen = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  left: number;
};

/** What the words under it take: as a panel at the foot, and with a keyboard up, down to 230 points of picture. */
const PHONES: Screen[] = [320, 340, 360, 375, 390, 393, 412, 430, 440].flatMap(
  (width) =>
    [568, 667, 736, 812, 844, 956].flatMap((height) =>
      [20, 47, 62].flatMap((top) => {
        const panels = [150, 200, 250, 300, 350, 420];
        const typing = [170, 230, 260, 300, 350, 420].map(
          (free) => height - free,
        );
        return [...panels, ...typing]
          .filter((bottom) => height - bottom - top >= 150)
          .map((bottom) => ({ width, height, top, bottom, left: 0 }));
      }),
    ),
);
const COMPUTERS: Screen[] = [
  [1024, 700],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1300],
].map(([width = 0, height = 0]) => ({
  width,
  height,
  top: 40,
  bottom: 40,
  left: 440,
}));
const SCREENS = [...PHONES, ...COMPUTERS];

/** The picture on a screen, with everything where it comes to rest. */
function at(screen: Screen, how: Partial<SceneState>, sway = 0) {
  const stage = new Stage({} as CanvasRenderingContext2D, "Figtree");
  const free = screen.width - screen.left;
  stage.width = screen.width;
  stage.height = screen.height;
  stage.half = free / 2;
  stage.centre = screen.left + stage.half;
  stage.unit = screen.left
    ? Math.min(Math.max(Math.min(free / 390, screen.height / 462), 1), 2.4)
    : Math.min(free / 390, 1.15);
  // Your head as far to one side as it goes.
  stage.time = (Math.PI / 2 / 0.35) * sway;
  stage.elapsed = 1;
  const { top, bottom, left } = screen;
  const state = Object.assign(new SceneState(), how, {
    frame: { top, bottom, left, right: 0 },
  });
  aim({ stage, state, photos: null as never });
  return { stage, state, line: screen.height - bottom - (left ? 0 : DUSK) };
}

/** How far in from the edge of the screen something is, on each side: less than nothing is past it. */
function margins(stage: Stage, { inner, outer, near, far }: Aside) {
  return [-1, 1].map((side) => {
    const [end] = stage.project([MIDDLE + side * outer, 0, near]);
    const [start] = stage.project([MIDDLE + side * inner, 0, far]);
    const [edge, free] =
      side < 0
        ? [stage.centre - stage.half, 1]
        : [stage.centre + stage.half, -1];
    return { end: (end - edge) * free, start: (start - edge) * free };
  });
}

const LOOKS: Partial<SceneState>[] = [
  { look: null },
  { look: "name" },
  { look: "wall" },
  { look: "you" },
];
const ROOMS: { room: HouseRoom; ways: Partial<SceneState>[] }[] = [
  {
    room: "chapter",
    ways: LOOKS.flatMap((look) => [look, { ...look, chairs: 1, rug: 1 }]),
  },
  {
    room: "council",
    ways: [
      ...LOOKS.slice(0, 2),
      { look: null, seated: 1 },
      { look: "seat", atSeat: 1, seated: 1 },
      { look: "seat", atSeat: 1, seated: 1, card: 19.6 },
      { look: null, seated: 1, chairs: 1, flags: 1 },
    ],
  },
];

describe.each(ROOMS)("what is at the sides of the $room's room", (its) => {
  const { room, ways } = its;
  const hung = [
    ...WINDOWS.map(([near, far]) => onSideWall(near - TRIM, far + TRIM)),
    ...(room === "chapter"
      ? GALLERY.map(([near, far]) => onSideWall(near, far))
      : []),
  ];

  it("is whole with a little air, or not in the picture, on every screen", () => {
    const cut: object[] = [];
    for (const screen of SCREENS)
      for (const way of ways)
        for (const sway of [-1, 0, 1]) {
          const { stage, state } = at(screen, { ...way, room, walk: 1 }, sway);
          const close = state.close?.at ?? 0;
          // Up close the chairs are moved aside, and the floor is under the words.
          const standing = STANDING[room].filter(({ inner }) =>
            inner > 0
              ? way.chairs && !close
              : room === "council" || (way.rug && !close),
          );
          for (const one of [...hung, ...standing]) {
            if (one.inner && hung.includes(one) && !inSight(stage, one))
              continue;
            for (const { end, start } of margins(stage, one))
              if (end < 3 && start > 0) cut.push({ screen, way, one, end });
          }
          if (close > 0 && close < 1) cut.push({ screen, way, close });
        }
    expect(cut).toEqual([]);
  });

  it("has every window on the side the words are on, on a computer, and no other half of one", () => {
    const windows = WINDOWS.map(([near, far]) =>
      onSideWall(near - TRIM, far + TRIM),
    );
    for (const screen of SCREENS) {
      const { stage } = at(screen, { room, walk: 1 });
      expect(windows.map((one) => inSight(stage, one, -1))).toEqual(
        windows.map((one) => screen.left > 0 || inSight(stage, one)),
      );
    }
  });

  it("still has something on its walls on every phone", () => {
    for (const screen of SCREENS) {
      const { stage } = at(screen, { room, walk: 1 });
      expect(hung.some((one) => inSight(stage, one))).toBe(true);
    }
  });

  it("has all that matters of the room between the top of the screen and the dark over the words", () => {
    const hidden: object[] = [];
    for (const screen of PHONES)
      for (const way of ways) {
        const { stage, state, line } = at(screen, { ...way, room, walk: 1 });
        const down = (y: number, z: number) => stage.project([MIDDLE, y, z])[1];
        const written = ({ alone, read }: SceneState): [number, number] =>
          alone?.at
            ? [down(YOU.top, 296), down(YOU.foot, 296)]
            : [down(LETTERED[room].top, 296), down(read?.at ?? 0, 296)];
        // Whole it is all of the wall, and up close it is what is written on it, or your card.
        const [from = 0, to = 0] = state.atSeat
          ? [down(SEAT.y - state.card, SEAT.z), down(SEAT.y, SEAT.z)]
          : state.close?.at
            ? written(state)
            : [down(ROOM.top, ROOM.back), down(ROOM.floor, 296)];
        // Written on the wall it may reach into where the dark begins.
        const last = state.close?.at && !state.atSeat ? line + 17 : line;
        if (from < screen.top || to > last + 0.5)
          hidden.push({ screen, way, from, to, line });
      }
    expect(hidden).toEqual([]);
  });
});

describe("the house from outside", () => {
  /** The ridge of the roof and its chimney: from, to, how high and how far away. */
  const ROOF = [
    [58, 302, 47.5, 10],
    [278, 296, 31, 26],
  ] as const;

  it("has its door and a code's lights over the dark, on every phone", () => {
    const hidden: object[] = [];
    for (const screen of PHONES)
      for (const porch of [0, 1])
        for (const letters of [null, "KTG"]) {
          const { stage, line } = at(screen, { porch, letters });
          const lights = stage.project([MIDDLE, 150, -23])[1];
          const step = stage.project([MIDDLE, 226, -22])[1];
          if (lights < screen.top || step > line + 0.5)
            hidden.push({ screen, porch, letters, lights, step, line });
        }
    expect(hidden).toEqual([]);
  });

  it("has a code's lights hanging clear of the columns", () => {
    const behind: object[] = [];
    for (const screen of SCREENS) {
      const { stage } = at(screen, { porch: 1 });
      const across = (x: number, z: number) => stage.project([x, 150, z])[0];
      for (const x of LIGHTS.at) {
        const [from, to] = [-1, 1].map((side) =>
          across(x + side * LIGHTS.half, LIGHTS.z),
        ) as [number, number];
        for (const column of COLUMNS.at)
          if (
            to > across(column, COLUMNS.z) &&
            from < across(column + COLUMNS.width, COLUMNS.z)
          )
            behind.push({ screen, x, column });
      }
    }
    expect(LIGHTS.at).toHaveLength(6);
    expect(behind).toEqual([]);
  });

  it("has all of the street in it on a computer, to the posts nearest you", () => {
    for (const screen of COMPUTERS)
      for (const letters of [null, "KTG"]) {
        const { stage } = at(screen, { letters });
        const reach =
          stage.project([MIDDLE + STREET.half, 0, STREET.z])[0] -
          stage.project([MIDDLE, 0, STREET.z])[0];
        expect(reach).toBeLessThan(stage.half);
        expect(reach).toBeGreaterThan(stage.half * 0.5);
      }
  });

  it("flies a chapter's flag under the clock and the camera, or not at all", () => {
    const over: object[] = [];
    let flown = 0;
    for (const screen of SCREENS)
      for (const porch of [0, 1]) {
        const { stage, state } = at(screen, { porch, letters: "KTG" });
        if (porch && !state.flies?.at) continue;
        const [, top] = stage.project([MIDDLE, 12.5, 12]);
        if (top < screen.top) over.push({ screen, porch, top });
        flown++;
      }
    expect(over).toEqual([]);
    expect(flown).toBeGreaterThan(SCREENS.length);
  });

  it("has all of the moon over the roof, the chimney and the flag, or none of it", () => {
    const cut: object[] = [];
    let out = 0;
    for (const screen of SCREENS)
      for (const porch of [0, 1])
        for (const letters of [null, "KTG"]) {
          const { stage, state } = at(screen, { porch, letters });
          if (!state.moon?.at) continue;
          out++;
          const { x, y } = moonOver(stage, porch, !!letters, state.frame);
          const radius = 28 * stage.unit;
          const under = ROOF.filter(([from, to, top, z]) => {
            const [left, over] = stage.project([from, top, z]);
            const [right] = stage.project([to, top, z]);
            return left < x + radius && right > x - radius && over < y + radius;
          });
          if (y < radius || under.length) cut.push({ screen, porch, letters });
        }
    expect(cut).toEqual([]);
    expect(out).toBeGreaterThan(SCREENS.length);
  });

  it("hangs the moon as low as a page asks, and never behind the house", () => {
    for (const screen of COMPUTERS) {
      const moon = (lower: number) => {
        const { stage, state } = at(screen, { setting: { moon: lower } });
        expect(state.moon?.at).toBe(1);
        return moonOver(stage, 0, false, state.frame, lower);
      };
      const { x, y } = moon(0);
      expect(moon(40)).toMatchObject({ x, y: y + 40 });
      const lowest = moon(5000).y;
      expect(lowest).toBeGreaterThan(y);
      expect(lowest).toBeLessThan(screen.height);
      const { state } = at(screen, { setting: { moon: null } });
      expect(state.moon?.at).toBe(0);
    }
  });

  it("keeps the moon clear of the menu's button", () => {
    const under: object[] = [];
    for (const screen of SCREENS)
      for (const porch of [0, 1]) {
        const { stage, state } = at(screen, { porch });
        // How far in the button comes, as both apps say it.
        const corners = 56;
        const frame = { ...state.frame, corners, menu: true };
        const { x } = moonOver(stage, porch, false, frame);
        const button = screen.width - corners;
        if (x + 28 * stage.unit > button - BUTTON)
          under.push({ screen, porch, x });
      }
    expect(under).toEqual([]);
  });

  it("has no lights left behind a computer's words at the porch", () => {
    const shown = (screen: Screen, porch: number) => {
      const { stage, state } = at(screen, { porch });
      const parts = { stage, state, photos: null as never };
      return ([-1, 1] as const).map((side) => lit(parts, side));
    };
    for (const screen of COMPUTERS) {
      expect(shown(screen, 0)).toEqual([1, 1]);
      expect(shown(screen, 1)).toEqual([0, 1]);
    }
    for (const screen of PHONES) expect(shown(screen, 1)).toEqual([1, 1]);
  });
});

it("sets a school's name inside its pennant, down to the last letter", () => {
  const WIDE = 0.62;
  let size = 0;
  const stage = new Stage(
    {
      set font(font: string) {
        size = Number(/([\d.]+)px/.exec(font)?.[1]);
      },
      measureText: (text: string) => ({ width: text.length * size * WIDE }),
    } as unknown as CanvasRenderingContext2D,
    "Figtree",
  );
  for (const name of ["CRU", "CYPRUS", "NORTHWEST", "MASSACHUSETTS"]) {
    const type = fitPennant(stage, name);
    const end = NAME.from + name.length * type * WIDE;
    expect(end).toBeLessThan(FELT.long);
    expect(type * CAPITAL).toBeLessThan(FELT.half * (1 - end / FELT.long));
    expect(size).toBe(type);
  }
});

import { describe, expect, it } from "vitest";
import { aim, isInside } from "./camera";
import { Stage } from "./draw/stage";
import { LETTERED, MIDDLE, ROOM, SEAT } from "./room/place";
import { DUSK } from "./stands";
import { SceneState } from "./state";
import type { HouseRoom } from "./view";

const SCREENS = [
  { name: "a small phone", width: 320, height: 568, left: 0, unit: 320 / 390 },
  { name: "a phone", width: 390, height: 844, left: 0, unit: 1 },
  { name: "a large phone", width: 440, height: 956, left: 0, unit: 440 / 390 },
  { name: "a computer", width: 1160, height: 740, left: 440, unit: 1.6 },
];

/** The way in, in the house's units: between the door's posts, from its arch to its step. */
const DOORWAY = { left: 164.5, right: 195.5, top: 160, bottom: 200 };

function standing(
  screen: (typeof SCREENS)[number],
  state: SceneState,
  bottom = 150,
): Stage {
  const stage = new Stage({} as CanvasRenderingContext2D, "Figtree");
  stage.width = screen.width;
  stage.height = screen.height;
  stage.unit = screen.unit;
  stage.half = (screen.width - screen.left) / 2;
  stage.centre = screen.left + stage.half;
  state.frame = {
    top: 60,
    right: 0,
    // As the apps give it: a phone's words never take the whole screen.
    bottom: screen.left ? 40 : Math.min(bottom, screen.height - 190),
    left: screen.left,
  };
  stage.elapsed = 1;
  aim({ stage, state, photos: null as never });
  return stage;
}

const HARDEST = SCREENS.flatMap((screen) =>
  (["chapter", "council"] as HouseRoom[]).map((room) => ({ ...screen, room })),
);

describe("the way in", () => {
  it.each(
    SCREENS.flatMap((screen) =>
      (["chapter", "council"] as HouseRoom[]).flatMap((room) =>
        [0, 1].map((porch) => ({ ...screen, room, porch })),
      ),
    ),
  )(
    "goes through the door on $name, to the $room's room, from porch $porch",
    ({ room, porch, ...screen }) => {
      const through: number[] = [];
      for (let walk = 0.5; walk < 1; walk += 0.005) {
        const state = new SceneState();
        Object.assign(state, { walk, porch, room, door: 1 });
        const stage = standing(screen, state);
        if (isInside({ stage, state, photos: null as never })) break;
        // The last stretch, where the doorway is all there is to see.
        if (stage.scaleAt(0) < stage.unit * 6) continue;
        const [left, top] = stage.project([DOORWAY.left, DOORWAY.top, 0]);
        const [right, bottom] = stage.project([
          DOORWAY.right,
          DOORWAY.bottom,
          0,
        ]);
        const middle = screen.height * 0.45;
        expect(left).toBeLessThan(stage.centre);
        expect(right).toBeGreaterThan(stage.centre);
        expect(top).toBeLessThan(middle);
        expect(bottom).toBeGreaterThan(middle);
        through.push(walk);
      }
      expect(through.length).toBeGreaterThan(5);
    },
  );

  it.each(HARDEST)(
    "has the doorway past every edge of the screen before the front wall is gone on $name, into the $room's room",
    ({ room, ...screen }) => {
      let last: Stage | null = null;
      // The walk is 2.6 seconds: a picture at a time.
      for (let walk = 0.6; walk < 1; walk += 1 / 156) {
        const state = new SceneState();
        Object.assign(state, { walk, room, door: 1 });
        const stage = standing(screen, state, 470);
        // The wall is drawn solid until it is this near (`front`).
        if (-stage.eye.z < 3) break;
        last = stage;
      }
      const stage = last as Stage;
      const scale = stage.scaleAt(0);
      for (const across of [0, screen.width])
        for (const down of [0, screen.height]) {
          const x = stage.eye.x + (across - stage.centre) / scale;
          const y = stage.eye.y + (down - stage.eye.level) / scale;
          expect(y).toBeLessThan(222);
          // Between its posts, or under its arch, which is half a circle.
          expect(Math.hypot(x - 180, Math.min(0, y - 178))).toBeLessThan(11);
        }
    },
  );

  it("never steps back", () => {
    let last = -Infinity;
    for (let walk = 0; walk <= 1.0001; walk += 0.01) {
      const state = new SceneState();
      state.walk = Math.min(1, walk);
      const { eye } = standing(SCREENS[1]!, state);
      expect(eye.z).toBeGreaterThanOrEqual(last);
      last = eye.z;
    }
  });
});

describe("in the room", () => {
  const BOTTOMS = [260, 330, 470];
  /** How big the wall is, with the eye on something or on all of it. */
  const wall = (
    screen: (typeof SCREENS)[number],
    look: Partial<SceneState>,
    bottom: number,
  ) => {
    const state = Object.assign(new SceneState(), { walk: 1 }, look);
    const stage = standing(screen, state, bottom);
    return { stage, state, size: stage.scaleAt(300) };
  };

  it.each(
    HARDEST.flatMap((screen) =>
      BOTTOMS.map((bottom) => ({ ...screen, bottom })),
    ),
  )(
    "never backs away from what is typed on $name, in the $room's room, with $bottom of words",
    ({ bottom, room, ...screen }) => {
      const whole = wall(screen, { room }, bottom);
      const closer = wall(screen, { room, look: "name" }, bottom);
      expect(closer.size).toBeGreaterThanOrEqual(whole.size - 1e-9);
    },
  );

  it("leaves the eye where it is on a computer, where the whole wall is in view", () => {
    const [whole, closer] = [{}, { look: "name" as const }].map((look) =>
      wall(SCREENS[3]!, look, 0),
    );
    expect(closer?.stage.eye).toEqual(whole?.stage.eye);
  });

  it.each(
    [320, 375, 390, 440].flatMap((width) =>
      [100, 130, 160, 190].map((free) => ({ width, free })),
    ),
  )(
    "holds all of a chapter's wall between the buttons in the corners, $width wide with $free over the words",
    ({ width, free }) => {
      const corners = 56;
      const stage = new Stage({} as CanvasRenderingContext2D, "Figtree");
      Object.assign(stage, { width, height: 700, elapsed: 1 });
      Object.assign(stage, { half: width / 2, centre: width / 2 });
      stage.unit = Math.min(width / 390, 1.15);
      const state = Object.assign(new SceneState(), { walk: 1, look: "wall" });
      const frame = { top: 20, right: 0, bottom: 680 - free, left: 0, corners };
      state.frame = frame;
      aim({ stage, state, photos: null as never });
      expect(state.close?.at).toBe(1);
      const { top, sides, half } = LETTERED.chapter;
      const [left, over] = stage.project([MIDDLE - half, top, 296]);
      const [right, under] = stage.project([MIDDLE + half, sides, 296]);
      expect(left).toBeGreaterThan(corners + 2);
      expect(right).toBeLessThan(width - corners - 2);
      expect(over).toBeGreaterThan(frame.top + 4);
      expect(under).toBeLessThan(frame.top + free - 4);
    },
  );

  it.each(
    HARDEST.flatMap((screen) =>
      [330, 470, 620].map((bottom) => ({ ...screen, bottom })),
    ),
  )(
    "never comes close on a page that has you far back, on $name, in the $room's room, with $bottom of words",
    ({ bottom, room, ...screen }) => {
      const words = { room, chairs: 1, look: "name" } as const;
      const { stage, state } = wall(
        screen,
        { ...words, setting: { far: true } },
        bottom,
      );
      expect(state.close?.at).toBe(0);
      // All of the wall is over the words, from its top down to its floor.
      const [, top] = stage.project([MIDDLE, ROOM.top, ROOM.back]);
      const [, floor] = stage.project([MIDDLE, ROOM.floor, ROOM.back]);
      expect(top).toBeGreaterThanOrEqual(state.frame.top);
      expect(floor).toBeLessThan(screen.height - state.frame.bottom);
    },
  );

  it.each(SCREENS)(
    "keeps your card clear of the words on $name while its name is typed",
    (screen) => {
      const { stage, state } = wall(
        screen,
        {
          room: "council",
          seat: { title: "President", name: "Casey" },
          seated: 1,
          look: "seat",
          atSeat: 1,
        },
        470,
      );
      const [, foot] = stage.project([180, SEAT.y, SEAT.z]);
      const words = screen.height - state.frame.bottom;
      expect(foot).toBeLessThanOrEqual(words - (screen.left ? 0 : DUSK));
      const [, head] = stage.project([180, SEAT.y - state.card, SEAT.z]);
      expect(head).toBeGreaterThanOrEqual(state.frame.top);
    },
  );
});

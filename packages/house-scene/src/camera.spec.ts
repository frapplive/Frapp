import { describe, expect, it } from "vitest";
import { aim, isInside } from "./camera";
import { Stage } from "./draw/stage";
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
  stage.centre = screen.left + (screen.width - screen.left) / 2;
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
      const closer = wall(
        screen,
        { room, look: 1, lookY: 66, lookHeight: 96 },
        bottom,
      );
      expect(closer.size).toBeGreaterThanOrEqual(whole.size - 1e-9);
    },
  );

  it("leaves the eye where it is on a computer, where the whole wall is in view", () => {
    const [whole, closer] = [{}, { look: 1, lookY: 66, lookHeight: 96 }].map(
      (look) => wall(SCREENS[3]!, look, 0),
    );
    expect(closer?.stage.eye).toEqual(whole?.stage.eye);
  });

  it.each(SCREENS)(
    "keeps your card clear of the words on $name while its name is typed",
    (screen) => {
      const seat = { title: "President", name: "Casey" };
      const { stage, state } = wall(
        screen,
        {
          room: "council",
          seat,
          look: 1,
          atSeat: 1,
          lookY: 122,
          lookHeight: 176,
        },
        470,
      );
      const [, foot] = stage.project([180, 184, 146]);
      expect(foot).toBeLessThanOrEqual(screen.height - state.frame.bottom);
      expect(state.cleared).toBeLessThan(0.01);
    },
  );

  it("clears the table away or leaves it, and never rests in between", () => {
    for (let bottom = 150; bottom < 380; bottom += 5) {
      const { state } = wall(SCREENS[0]!, { room: "council" }, bottom);
      expect(state.cleared > 0.99 || state.cleared < 0.01).toBe(true);
    }
  });
});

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

function standing(screen: (typeof SCREENS)[number], state: SceneState): Stage {
  const stage = new Stage({} as CanvasRenderingContext2D, "Figtree");
  stage.width = screen.width;
  stage.height = screen.height;
  stage.unit = screen.unit;
  stage.centre = screen.left + (screen.width - screen.left) / 2;
  state.frame = {
    top: 60,
    right: 0,
    bottom: screen.left ? 40 : 150,
    left: screen.left,
  };
  aim({ stage, state, photos: null as never });
  return stage;
}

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

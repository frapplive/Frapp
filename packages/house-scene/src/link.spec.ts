import { describe, expect, it } from "vitest";
import { HouseLink } from "./link";
import { FRAPP_HOUSE, type HouseCommand } from "./view";

const FRAME = { top: 80, right: 0, bottom: 300, left: 0 };

/** A link, and what it said, one list for each time it spoke. */
function linked() {
  const told: HouseCommand[][] = [];
  return { link: new HouseLink((commands) => told.push(commands)), told };
}

describe("an app's end of the drawing", () => {
  it("tells a drawing that has just opened everything at once, the frame before the view", () => {
    const { link, told } = linked();
    link.show(FRAPP_HOUSE);
    link.leaveFree(FRAME);
    link.move(true);
    expect(told).toEqual([]);

    link.opened();
    expect(told).toEqual([
      [
        { type: "motion", reduced: true },
        { type: "pause", paused: false },
        { type: "frame", frame: FRAME },
        { type: "view", view: FRAPP_HOUSE },
      ],
    ]);
  });

  it("tells an open one only what changed", () => {
    const { link, told } = linked();
    link.opened();
    told.length = 0;
    link.show(FRAPP_HOUSE);
    link.finish();
    expect(told).toEqual([
      [{ type: "view", view: FRAPP_HOUSE }],
      [{ type: "finish" }],
    ]);
  });

  it("puts the next one right after the phone closed one", () => {
    const { link, told } = linked();
    link.opened();
    link.closed();
    told.length = 0;
    const porch = { ...FRAPP_HOUSE, place: "porch" as const };
    link.show(porch);
    expect(told).toEqual([]);
    link.opened();
    expect(told[0]).toContainEqual({ type: "view", view: porch });
  });
});

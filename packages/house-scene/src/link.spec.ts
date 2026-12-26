import { describe, expect, it } from "vitest";
import { HouseLink } from "./link";
import { FRAPP_HOUSE, type HouseCommand } from "./view";

const FRAME = { top: 80, right: 0, bottom: 300, left: 0 };

/** A link, and what it said, one list for each time it spoke. */
function linked() {
  const told: HouseCommand[][] = [];
  const link = new HouseLink();
  const open = () => link.opened((commands) => told.push(commands));
  return { link, open, told };
}

describe("an app's end of the drawing", () => {
  it("tells a drawing that has just opened everything at once, the frame before the view", () => {
    const { link, open, told } = linked();
    link.show(FRAPP_HOUSE);
    link.leaveFree(FRAME);
    link.move(true);
    expect(told).toEqual([]);

    open();
    expect(told).toEqual([
      [
        { type: "motion", reduced: true },
        { type: "pause", paused: false },
        { type: "frame", frame: FRAME },
        { type: "view", view: FRAPP_HOUSE },
      ],
    ]);
  });

  it("tells it what is round the house before what to show, and again when that changes", () => {
    const { link, open, told } = linked();
    link.show(FRAPP_HOUSE);
    link.leaveFree(FRAME);
    link.surround({ far: true });
    open();
    expect(told[0]!.map(({ type }) => type)).toEqual([
      "motion",
      "pause",
      "setting",
      "frame",
      "view",
    ]);
    link.surround({ moon: null });
    expect(told[1]).toEqual([{ type: "setting", setting: { moon: null } }]);
  });

  it("tells an open one only what changed", () => {
    const { link, open, told } = linked();
    open();
    told.length = 0;
    link.show(FRAPP_HOUSE);
    link.finish();
    expect(told).toEqual([
      [{ type: "view", view: FRAPP_HOUSE }],
      [{ type: "finish" }],
    ]);
  });

  it("puts the next one right after the phone closed one", () => {
    const { link, open, told } = linked();
    open();
    link.closed();
    told.length = 0;
    const porch = { ...FRAPP_HOUSE, place: "porch" as const };
    link.show(porch);
    expect(told).toEqual([]);
    open();
    expect(told[0]).toContainEqual({ type: "view", view: porch });
  });
});

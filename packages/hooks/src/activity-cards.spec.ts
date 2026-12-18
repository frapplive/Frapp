import { describe, expect, it } from "vitest";
import {
  canHideActivityCard,
  hideActivityCard,
  moveActivityCard,
  showActivityCard,
  type ActivityCardArrangement,
} from "./activity-cards";

const start: ActivityCardArrangement = {
  shown: ["nudge", "todo", "running"],
  hidden: [],
};

describe("To do", () => {
  it("can't be hidden", () => {
    expect(canHideActivityCard("todo")).toBe(false);
    expect(hideActivityCard(start, "todo")).toBe(start);
  });
});

describe("editing", () => {
  it("moves a card one place, and not off either end", () => {
    const down = moveActivityCard(start, "nudge", 1);
    expect(down.shown.slice(0, 2)).toEqual(["todo", "nudge"]);
    expect(moveActivityCard(start, "nudge", -1)).toBe(start);
    expect(moveActivityCard(start, "running", 1)).toBe(start);
  });

  it("hides and brings back a card where the default puts it", () => {
    const hidden = hideActivityCard(start, "running");
    expect(hidden.shown).not.toContain("running");
    expect(hidden.hidden).toEqual(["running"]);
    const back = showActivityCard(hidden, "running", "officer");
    expect(back).toEqual(start);
  });
});

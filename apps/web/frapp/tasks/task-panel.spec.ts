import { describe, expect, it } from "vitest";
import { taskPanelStep } from "./task-panel";

describe("taskPanelStep (#8003)", () => {
  it("steps to the task above or below, and stops at either end", () => {
    const order = ["a", "b", "c"];
    expect(taskPanelStep(order, "b", 1)).toBe("c");
    expect(taskPanelStep(order, "b", -1)).toBe("a");
    expect(taskPanelStep(order, "c", 1)).toBeNull();
    expect(taskPanelStep(order, "a", -1)).toBeNull();
    expect(taskPanelStep(order, "gone", 1)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  postingPanelAddress,
  taskPanelAddress,
  taskPanelStep,
} from "./task-panel";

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

describe("taskPanelAddress (#8003)", () => {
  it("keeps the list's day, view and scope, and nothing else", () => {
    const params = new URLSearchParams(
      "view=tasks&whose=chapter&day=2026-12-15&task=a&edit=1&who=1&posting=p",
    );
    expect(taskPanelAddress(params, "b")).toBe(
      "/events?day=2026-12-15&view=tasks&whose=chapter&task=b",
    );
    expect(taskPanelAddress(params, null)).toBe(
      "/events?day=2026-12-15&view=tasks&whose=chapter",
    );
    expect(taskPanelAddress(new URLSearchParams(), null)).toBe("/events");
  });
});

describe("postingPanelAddress (#7840)", () => {
  it("opens a posting, or its Edit, keeping the list's day, view and scope", () => {
    const params = new URLSearchParams(
      "view=tasks&whose=chapter&day=2026-12-15&task=a&posting=old",
    );
    expect(postingPanelAddress(params, "p1")).toBe(
      "/events?day=2026-12-15&view=tasks&whose=chapter&posting=p1",
    );
    expect(postingPanelAddress(params, "p1", { edit: true })).toBe(
      "/events?day=2026-12-15&view=tasks&whose=chapter&posting=p1&edit=1",
    );
  });
});

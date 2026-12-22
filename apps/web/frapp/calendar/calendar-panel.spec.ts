import { describe, expect, it } from "vitest";
import {
  dayPanelAddress,
  panelAddress,
  panelStep,
  postingPanelAddress,
  validDayParam,
  type PanelItem,
} from "./calendar-panel";

const task = (id: string): PanelItem => ({ kind: "task", id });
const event = (id: string): PanelItem => ({ kind: "event", id });
const day = (id: string): PanelItem => ({ kind: "day", id });

describe("panelStep (#8003, #8138)", () => {
  it("steps to the row above or below, task or event, and stops at either end", () => {
    const order = [task("a"), event("b"), task("c")];
    expect(panelStep(order, event("b"), 1)).toEqual(task("c"));
    expect(panelStep(order, event("b"), -1)).toEqual(task("a"));
    expect(panelStep(order, task("c"), 1)).toBeNull();
    expect(panelStep(order, task("a"), -1)).toBeNull();
    expect(panelStep(order, task("gone"), 1)).toBeNull();
    // A task and an event may share an id; the kind tells them apart.
    expect(panelStep(order, event("a"), 1)).toBeNull();
  });
});

describe("panelAddress (#8003, #8138)", () => {
  it("keeps the list's day, view and scope, and nothing else", () => {
    const params = new URLSearchParams(
      "view=tasks&whose=chapter&day=2026-12-15&task=a&edit=1&who=1&posting=p",
    );
    expect(panelAddress(params, task("b"))).toBe(
      "/events?day=2026-12-15&view=tasks&whose=chapter&task=b",
    );
    expect(panelAddress(params, null)).toBe(
      "/events?day=2026-12-15&view=tasks&whose=chapter",
    );
    expect(panelAddress(new URLSearchParams(), null)).toBe("/events");
  });

  it("opens one at a time: an event closes the task, and the other way", () => {
    expect(
      panelAddress(new URLSearchParams("day=2026-12-18&task=a"), event("e")),
    ).toBe("/events?day=2026-12-18&event=e");
    expect(
      panelAddress(new URLSearchParams("event=e&tab=notes"), task("a")),
    ).toBe("/events?task=a");
  });

  it("opens a day and steps back one level on close", () => {
    expect(panelAddress(new URLSearchParams(), day("2026-12-08"))).toBe(
      "/events?day=2026-12-08",
    );
    expect(
      panelAddress(new URLSearchParams("day=2026-12-08&event=e1"), day("2026-12-09")),
    ).toBe("/events?day=2026-12-09");
    // Closing an item with day returns to that day.
    expect(
      panelAddress(new URLSearchParams("day=2026-12-08&event=e1"), null),
    ).toBe("/events?day=2026-12-08");
    // Closing the day itself drops day.
    expect(panelAddress(new URLSearchParams("day=2026-12-08"), null)).toBe(
      "/events",
    );
    expect(dayPanelAddress("2026-12-08")).toBe("/events?day=2026-12-08");
  });
});

describe("validDayParam", () => {
  it("accepts real ISO dates and rejects impossible ones", () => {
    expect(validDayParam("2026-12-08")).toBe("2026-12-08");
    expect(validDayParam("2026-02-31")).toBeUndefined();
    expect(validDayParam(null)).toBeUndefined();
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

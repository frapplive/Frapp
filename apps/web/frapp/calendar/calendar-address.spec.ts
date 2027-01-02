import { expect, it } from "vitest";
import { eventRowHref, validDayParam } from "./calendar-address";

it("accepts a day the calendar has, and no other", () => {
  expect(validDayParam("2026-12-08")).toBe("2026-12-08");
  expect(validDayParam("2026-02-31")).toBeUndefined();
  expect(validDayParam("tomorrow")).toBeUndefined();
  expect(validDayParam(null)).toBeUndefined();
});

it("opens a row's event where its reader sees it", () => {
  expect(eventRowHref({ id: "e1" })).toBe("/events?event=e1");
  // The council's event, as the chapter sees it, and as the council runs it.
  const visit = eventRowHref({ id: "e1", council: {} });
  const own = eventRowHref({ id: "e1", council: {}, own: {} });
  expect(new Set(["/events?event=e1", visit, own]).size).toBe(3);
  expect(visit).toMatch(/^\/events\?/);
  expect(own).toMatch(/^\/council/);
});

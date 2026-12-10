import { describe, expect, it } from "vitest";
import {
  MINUTES_SCHEDULE_POSTED,
  minutesScheduleLine,
} from "./minutes-schedule-line";

describe("minutesScheduleLine", () => {
  it("counts the viewer's open tasks from the minutes, as R7Phones draws it", () => {
    expect(minutesScheduleLine(2)).toBe("Minutes posted · 2 tasks for you");
    expect(minutesScheduleLine(1)).toBe("Minutes posted · 1 task for you");
  });

  it("leaves the count out at none", () => {
    expect(minutesScheduleLine(0)).toBe(MINUTES_SCHEDULE_POSTED);
    expect(minutesScheduleLine(-1)).toBe("Minutes posted");
  });
});

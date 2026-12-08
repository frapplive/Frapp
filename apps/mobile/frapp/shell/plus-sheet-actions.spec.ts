import { describe, expect, it } from "vitest";
import { plusSheetActions } from "./places";

/**
 * The plus's actions are the app's one New list less Host check-in: the
 * new Frapp takes no codes (Paul, 2026-12-06, #7005).
 */
describe("the plus's actions", () => {
  it("leaves Host check-in out and keeps the rest in order", () => {
    expect(
      plusSheetActions(["newEvent", "hostCheckIn", "newTask", "search"]),
    ).toEqual(["newEvent", "newTask", "search"]);
  });
});

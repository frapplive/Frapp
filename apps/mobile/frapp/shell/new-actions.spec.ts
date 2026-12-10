import { describe, expect, it } from "vitest";
import { NEW_ACTION_ORDER } from "@repo/validation";
import { newActionPath } from "./new-actions";
import { SHELL_PATHS } from "./places";

/**
 * Where each of New's actions opens, for the plus sheet and the Ask page
 * both (3E5, #7366): one address per action.
 */
describe("newActionPath", () => {
  it("opens Search, New message, New event and New task on their own screens", () => {
    expect(newActionPath("search")).toBe(SHELL_PATHS.search);
    expect(newActionPath("message")).toBe(SHELL_PATHS.newMessage);
    expect(newActionPath("newEvent")).toBe(SHELL_PATHS.eventNew);
    expect(newActionPath("newTask")).toBe(SHELL_PATHS.taskNew);
  });

  it("opens every other action's placeholder, named by its key", () => {
    for (const key of NEW_ACTION_ORDER) {
      if (["search", "message", "newEvent", "newTask"].includes(key)) continue;
      expect(newActionPath(key)).toBe(`${SHELL_PATHS.newThing}?action=${key}`);
    }
  });
});

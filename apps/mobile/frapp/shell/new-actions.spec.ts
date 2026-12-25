import { describe, expect, it } from "vitest";
import { NEW_ACTION_ORDER } from "@repo/validation";
import { newActionPath } from "./new-actions";
import {
  PLACE_PATHS,
  SHELL_PATHS,
  TABS,
  isTabPath,
  phoneNewActions,
} from "./places";

/**
 * Where each of New's actions opens, and which of the app's one New list
 * the phone starts: one address per action.
 */
describe("newActionPath", () => {
  it("opens New message, New event and New task on their own screens", () => {
    expect(newActionPath("message")).toBe(SHELL_PATHS.newMessage);
    expect(newActionPath("newEvent")).toBe(SHELL_PATHS.eventNew);
    expect(newActionPath("newEvent", true)).toBe(SHELL_PATHS.councilEventNew);
    expect(newActionPath("newTask")).toBe(SHELL_PATHS.taskNew);
  });

  it("opens Log hours and Study on your Profile's Hours tab (3D7, #7439)", () => {
    expect(newActionPath("logHours")).toBe(
      `${TABS.profile.path}?open=service&new=1`,
    );
    expect(newActionPath("study")).toBe(`${TABS.profile.path}?open=study`);
    expect(isTabPath(newActionPath("logHours"))).toBe(true);
  });

  it("opens New minutes, Invite and Upload on real screens (#8191)", () => {
    expect(newActionPath("newMinutes")).toBe(SHELL_PATHS.minutesNew);
    expect(newActionPath("invite")).toBe(`${PLACE_PATHS.directory}?new=1`);
    expect(newActionPath("upload")).toBe(SHELL_PATHS.resourceUpload);
  });

  it("starts all but Host check-in and Search, in the shared order", () => {
    expect(
      phoneNewActions(["newEvent", "hostCheckIn", "newTask", "search"]),
    ).toEqual(["newEvent", "newTask"]);
  });

  it("gives every action New offers an address of its own", () => {
    const paths = phoneNewActions(NEW_ACTION_ORDER).map((key) =>
      newActionPath(key),
    );
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path.startsWith("/")).toBe(true);
  });
});

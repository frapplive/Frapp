import { describe, expect, it } from "vitest";
import { isMoveScreenName } from "@repo/observability";
import { moveScreenFor } from "./move-screen";

const route = (...names: string[]) => ["(app)", ...names];

describe("moveScreenFor on the phone (#7604)", () => {
  it.each([
    [route("(tabs)"), {}, "home"],
    [route("channel"), { channel: "5f0c" }, "channel"],
    [route("thread"), { channel: "5f0c", thread: "aa" }, "thread/channel"],
    [route("settings-page"), { page: "members" }, "settings-page/page"],
    [route("event"), { id: "8c1e" }, "event/id"],
    [route("[...missing]"), { missing: ["jane-doe"] }, "[missing]"],
  ])("names %j %j as %s", (segments, params, screen) => {
    const named = moveScreenFor(segments, "/somewhere", params);
    expect(named.screen).toBe(screen);
    expect(isMoveScreenName(named.screen)).toBe(true);
  });

  it("never names a route by a value it was opened with, or the words a catch-all caught", () => {
    const { screen } = moveScreenFor(route("[...missing]"), "/jane-doe/5f0c2a", {});
    expect(screen).not.toMatch(/jane|5f0c/);
  });

  it("leaves out a parameter no route has, whose name a link could make anything", () => {
    const { screen } = moveScreenFor(route("settings-page"), "/settings-page", {
      page: "members",
      "jane-doe": "1",
    });
    expect(screen).toBe("settings-page/page");
  });

  it("re-arms on another conversation in the same route", () => {
    expect(moveScreenFor(route("channel"), "/channel", { channel: "a" }).of).not.toBe(
      moveScreenFor(route("channel"), "/channel", { channel: "b" }).of,
    );
  });
});

import { describe, expect, it } from "vitest";
import { isMoveScreenName } from "@repo/observability";
import { moveScreenFor } from "./move-screen";

describe("moveScreenFor on the phone (#7604)", () => {
  it.each([
    ["/x", {}, "home"],
    ["/x/channel", { channel: "5f0c" }, "channel"],
    ["/x/thread", { channel: "5f0c", thread: "aa" }, "thread/channel"],
    ["/x/settings-page", { page: "members" }, "settings-page/page"],
    ["/x/event", { id: "8c1e" }, "event/id"],
  ])("names %s %j as %s", (pathname, params, screen) => {
    const named = moveScreenFor(pathname, params);
    expect(named.screen).toBe(screen);
    expect(isMoveScreenName(named.screen)).toBe(true);
  });

  it("never names a route by a value it was opened with", () => {
    const { screen } = moveScreenFor("/x/5f0c2a", { channel: "5f0c2a" });
    expect(screen).not.toMatch(/5f0c/);
  });

  it("re-arms on another conversation in the same route", () => {
    expect(moveScreenFor("/x/channel", { channel: "a" }).of).not.toBe(
      moveScreenFor("/x/channel", { channel: "b" }).of,
    );
  });
});

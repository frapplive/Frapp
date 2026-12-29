import { describe, expect, it } from "vitest";
import { isMoveScreenName } from "@repo/observability";
import { moveScreenFor } from "./move-screen";
import { RESOURCE_FILE_FROM_PARAM } from "./places";

const route = (...names: string[]) => ["(app)", ...names];

describe("moveScreenFor on the phone (#7604)", () => {
  it.each([
    [route("(tabs)"), {}, "home"],
    [route("channel"), { channel: "5f0c" }, "channel"],
    [route("thread"), { channel: "5f0c", thread: "aa" }, "thread/channel"],
    [route("settings-page"), { page: "billing" }, "settings-page/billing"],
    [
      route("settings-page"),
      { page: "roles", view: "role", item: "r-rec" },
      "settings-page/roles/item/view",
    ],
    [route("event"), { id: "8c1e" }, "event/id"],
    // One name, wherever the file was opened from.
    [
      route("resource-file"),
      { id: "d1", [RESOURCE_FILE_FROM_PARAM]: "chat" },
      "resource-file/id",
    ],
    [route("[...missing]"), { missing: ["jane-doe"] }, "[missing]"],
    [["(auth)", "sign-in"], {}, "sign-in"],
    [["(auth)", "chapters"], {}, "choose-chapter"],
  ])("names %j %j as %s", (segments, params, screen) => {
    const named = moveScreenFor(segments, "/somewhere", params);
    expect(named.screen).toBe(screen);
    expect(isMoveScreenName(named.screen)).toBe(true);
  });

  it("never names a route by a value it was opened with, or the words a catch-all caught", () => {
    const { screen } = moveScreenFor(
      route("[...missing]"),
      "/jane-doe/5f0c2a",
      {},
    );
    expect(screen).not.toMatch(/jane|5f0c/);
  });

  it("leaves out a parameter no route has, whose name a link could make anything", () => {
    const { screen } = moveScreenFor(route("settings-page"), "/settings-page", {
      page: "members",
      "jane-doe": "1",
    });
    expect(screen).toBe("settings-page/members");
  });

  it("names the card of someone at another chapter without saying who", () => {
    const { screen } = moveScreenFor(route("other-person"), "/other-person", {
      person: "kai",
      chapter: "delta",
      channel: "sdm",
    });
    expect(screen).toBe("other-person/channel/chapter/person");
  });

  it.each([["jane-doe"], [["billing", "jane-doe"]], ["Billing"], [""]])(
    "names a page of Settings only when it is one of ours: not %j",
    (page) => {
      const { screen } = moveScreenFor(
        route("settings-page"),
        "/settings-page",
        { page },
      );
      expect(screen).toBe(page ? "settings-page/page" : "settings-page");
    },
  );

  it("names no other route by a value, though it is a page's", () => {
    const { screen } = moveScreenFor(route("event"), "/event", {
      id: "billing",
      page: "billing",
    });
    expect(screen).toBe("event/id/page");
  });

  it("re-arms on another conversation in the same route", () => {
    expect(
      moveScreenFor(route("channel"), "/channel", { channel: "a" }).of,
    ).not.toBe(
      moveScreenFor(route("channel"), "/channel", { channel: "b" }).of,
    );
  });

  it.each([
    ["channel", { channel: "a" }, { message: "9" }],
    ["channel", { channel: "a" }, { still: "1" }],
    ["channel", { channel: "a" }, { resume: "1" }],
    ["thread", { channel: "a", thread: "b" }, { message: "9" }],
    ["photo-album", { album: "a" }, { add: "1" }],
    ["directory", {}, { new: "1" }],
    ["(tabs)", {}, { then: "/event?id=e" }],
  ])("says what %s %j is once it took %j off", (name, params, marks) => {
    const at = (opened: Record<string, string>) =>
      moveScreenFor(route(name), `/${name}`, opened);
    const { of, unmarked } = at({ ...params, ...marks });
    expect(unmarked).toBe(at(params).of);
    expect(unmarked).not.toBe(of);
  });
});

import { describe, expect, it } from "vitest";
import { isMoveScreenName } from "@repo/observability";
import { moveScreenFor } from "./move-screen";

describe("moveScreenFor (#7604)", () => {
  it.each([
    ["/chat", "", "chat"],
    ["/chat", "?channel=5f0c2a&thread=aa11", "chat/channel/thread"],
    ["/chat", "?channel=5f0c2a&message=99", "chat/channel"],
    ["/settings/members", "", "settings/members"],
    ["/settings/chapter/roles", "", "settings/chapter/roles"],
    ["/f/tau-nu-fall", "", "f/[id]"],
    ["/x/join", "?code=ABC123", "x/join"],
    ["/", "", "home"],
  ])("names %s%s as %s", (pathname, search, screen) => {
    const named = moveScreenFor(pathname, search);
    expect(named.screen).toBe(screen);
    expect(isMoveScreenName(named.screen)).toBe(true);
  });

  it("names a meeting by its route, never its id", () => {
    const { screen } = moveScreenFor(
      "/meetings/8c1e2f3a-0000-4000-8000-000000000000/notes",
      "",
    );
    expect(screen).not.toMatch(/8c1e/);
    expect(isMoveScreenName(screen)).toBe(true);
  });

  it("re-arms on another conversation in the same place", () => {
    expect(moveScreenFor("/chat", "?channel=a").of).not.toBe(
      moveScreenFor("/chat", "?channel=b").of,
    );
  });
});

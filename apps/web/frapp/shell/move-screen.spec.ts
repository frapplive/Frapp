import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isMoveScreenName } from "@repo/observability";
import { moveScreenFor, ROUTE_WORDS } from "./move-screen";

/** Every static folder name under a directory, groups and params left out. */
function routeFolders(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => [
      ...(/^[[(]/.test(entry.name) ? [] : [entry.name]),
      ...routeFolders(join(dir, entry.name)),
    ]);
}

describe("moveScreenFor (#7604)", () => {
  it.each([
    ["/chat", "", "chat"],
    ["/chat", "?channel=5f0c2a&thread=aa11", "chat/channel/thread"],
    ["/chat", "?channel=5f0c2a&message=99", "chat/channel"],
    ["/settings/members", "", "settings/members"],
    ["/settings/chapter/roles", "", "settings/chapter/roles"],
    ["/f/tau-nu-fall", "", "f/[id]"],
    ["/join", "?code=ABC123", "join"],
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

  it("keeps no word that isn't the code's own", () => {
    expect(moveScreenFor("/chat/sigma-alumni", "").screen).toBe("chat/[id]");
    expect(moveScreenFor("/jane-doe", "").screen).toBe("[id]");
  });

  it("knows every route folder of the new tree", () => {
    const app = join(import.meta.dirname, "../../app/(frapp)");
    const missing = [...new Set(routeFolders(app))].filter(
      (name) => !ROUTE_WORDS.has(name),
    );
    expect(missing).toEqual([]);
  });

  it("re-arms on another conversation in the same place", () => {
    expect(moveScreenFor("/chat", "?channel=a").of).not.toBe(
      moveScreenFor("/chat", "?channel=b").of,
    );
  });

  it.each([
    ["/chat", "?channel=a&message=9", "?channel=a"],
    ["/chat", "?channel=a&thread=b&message=9", "?channel=a&thread=b"],
    ["/messages", "?channel=a&message=9", "?channel=a"],
    // A box over the page, which the address lets go once it is open.
    ["/members", "?new=1", ""],
    ["/profile", "?open=service&new=1", "?open=service"],
    ["/members", "?asks=actives", ""],
    ["/members", "?tab=invited&space=c", "?tab=invited"],
    ["/settings/account", "?setting=email", ""],
  ])(
    "says what %s%s is once its page took the mark off",
    (path, link, left) => {
      const { of, unmarked } = moveScreenFor(path, link);
      expect(unmarked).toBe(moveScreenFor(path, left).of);
      expect(unmarked).not.toBe(of);
    },
  );

  it.each([
    // In the screen's name: without it, it is another screen.
    ["/events", "?event=e&excuse=1"],
    ["/chat", "?channel=a&pane=details"],
    // A form that is open while the address has it.
    ["/messages", "?new=1"],
    ["/events", "?new=1"],
    ["/documents", "?type=minutes&new=minutes"],
    ["/documents", "?new=1"],
    ["/council-events", "?new=1"],
    ["/council-events", "?day=2026-10-02&new=1"],
  ])("goes somewhere when %s%s loses it", (path, search) => {
    const { of, unmarked } = moveScreenFor(path, search);
    expect(unmarked).toBe(of);
  });
});

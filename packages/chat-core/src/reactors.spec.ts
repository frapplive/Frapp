import { describe, expect, it } from "vitest";
import { visibleReactions, type BlockState } from "./blocks";
import { ALL_REACTORS_TAB, reactorTabs } from "./reactors";
import { reactionActionType } from "./types";

const thumbs = reactionActionType("👍");
const party = reactionActionType("🎉");

describe("reactorTabs", () => {
  it("has no tabs when nobody has reacted", () => {
    expect(reactorTabs({}, "me")).toEqual([]);
    expect(reactorTabs(null, "me")).toEqual([]);
    expect(reactorTabs({ [thumbs]: [] }, "me")).toEqual([]);
  });

  it("puts All first, then one tab per emoji in chip order", () => {
    const tabs = reactorTabs({ [thumbs]: ["a", "b"], [party]: ["b"] }, "me");
    expect(tabs.map((tab) => [tab.key, tab.emoji])).toEqual([
      [ALL_REACTORS_TAB, null],
      [thumbs, "👍"],
      [party, "🎉"],
    ]);
    expect(tabs[0]!.rows).toEqual([
      { userId: "a", emojis: ["👍"] },
      { userId: "b", emojis: ["👍", "🎉"] },
    ]);
  });

  it("lists the viewer first in every tab", () => {
    const tabs = reactorTabs(
      { [thumbs]: ["a", "me", "b"], [party]: ["c", "me"] },
      "me",
    );
    for (const tab of tabs) expect(tab.rows[0]!.userId).toBe("me");
    expect(tabs[1]!.rows.map((row) => row.userId)).toEqual(["me", "a", "b"]);
  });

  it("skips action types that are not reactions", () => {
    const tabs = reactorTabs({ vote_yes: ["a"], [thumbs]: ["b"] }, "me");
    expect(tabs.map((tab) => tab.key)).toEqual([ALL_REACTORS_TAB, thumbs]);
    expect(tabs[0]!.rows.map((row) => row.userId)).toEqual(["b"]);
  });

  it("never names a blocked member, and its counts match the chips", () => {
    const blockState: BlockState = {
      status: "ready",
      ids: new Set(["blocked"]),
      unblocked: new Set(),
      cleared: new Set(),
    };
    const reactions = visibleReactions(
      { [thumbs]: ["a", "blocked"], [party]: ["blocked"] },
      blockState,
      "me",
    );
    const tabs = reactorTabs(reactions, "me");
    expect(tabs.map((tab) => [tab.key, tab.rows.length])).toEqual([
      [ALL_REACTORS_TAB, 1],
      [thumbs, 1],
    ]);
    expect(JSON.stringify(tabs)).not.toContain("blocked");
  });
});

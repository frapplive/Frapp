import { describe, expect, it } from "vitest";
import { visibleReactions, type BlockState } from "./blocks";
import {
  ALL_REACTORS_TAB,
  reactedByLabel,
  reactionEntries,
  reactorTabs,
} from "./reactors";
import { reactionActionType } from "./types";

const thumbs = reactionActionType("👍");
const party = reactionActionType("🎉");

describe("reactionEntries", () => {
  it("keeps the stored order, the stored action and who reacted", () => {
    expect(reactionEntries({ [party]: ["b"], [thumbs]: ["a", "b"] })).toEqual([
      { emoji: "🎉", action: party, users: ["b"] },
      { emoji: "👍", action: thumbs, users: ["a", "b"] },
    ]);
  });

  it("leaves out an emoji nobody holds, a vote, and a bad row", () => {
    expect(
      reactionEntries({
        [thumbs]: [],
        vote_yes: ["a"],
        [party]: null as unknown as string[],
      }),
    ).toEqual([]);
    expect(reactionEntries(null)).toEqual([]);
  });
});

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

describe("reactedByLabel", () => {
  const names: Record<string, string> = {
    a: "Alex Brandt",
    b: "Sam Ortiz",
    c: "Jordan Lee",
  };
  const nameOf = (userId: string) => names[userId] ?? `Member ${userId}`;

  it("draws nothing when nobody reacted", () => {
    expect(reactedByLabel("👍", [], "me", nameOf)).toBeNull();
  });

  it("names one, two and three reactors the way a sentence does", () => {
    expect(reactedByLabel("👍", ["a"], "me", nameOf)).toBe(
      "Reacted with 👍 by Alex Brandt",
    );
    expect(reactedByLabel("👍", ["a", "b"], "me", nameOf)).toBe(
      "Reacted with 👍 by Alex Brandt and Sam Ortiz",
    );
    expect(reactedByLabel("👍", ["a", "b", "c"], "me", nameOf)).toBe(
      "Reacted with 👍 by Alex Brandt, Sam Ortiz and Jordan Lee",
    );
  });

  it("puts You first when the viewer reacted", () => {
    expect(reactedByLabel("🎉", ["a", "me", "b"], "me", nameOf)).toBe(
      "Reacted with 🎉 by You, Alex Brandt and Sam Ortiz",
    );
    expect(reactedByLabel("🎉", ["me"], "me", nameOf)).toBe(
      "Reacted with 🎉 by You",
    );
  });

  it("counts everyone past the cap instead of naming them", () => {
    const many = ["me", "a", "b", "c", "d", "e"];
    expect(reactedByLabel("👍", many, "me", nameOf, 2)).toBe(
      "Reacted with 👍 by You, Alex Brandt and 4 others",
    );
    expect(reactedByLabel("👍", ["a", "b", "c"], null, nameOf, 2)).toBe(
      "Reacted with 👍 by Alex Brandt, Sam Ortiz and 1 other",
    );
  });

  it("names at most twelve by default", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `u${i}`);
    const label = reactedByLabel("👍", twenty, null, nameOf)!;
    expect(label).toContain("Member u11 and 8 others");
    expect(label).not.toContain("Member u12");
  });

  it("names someone once however often the server repeats them", () => {
    expect(reactedByLabel("👍", ["a", "a", "me", "me"], "me", nameOf)).toBe(
      "Reacted with 👍 by You and Alex Brandt",
    );
  });

  it("never names a blocked member once the block list has run", () => {
    const blockState: BlockState = {
      status: "ready",
      ids: new Set(["b"]),
      unblocked: new Set(),
      cleared: new Set(),
    };
    const shown = visibleReactions({ [thumbs]: ["a", "b"] }, blockState, "me");
    expect(reactedByLabel("👍", shown[thumbs] ?? [], "me", nameOf)).toBe(
      "Reacted with 👍 by Alex Brandt",
    );
  });
});

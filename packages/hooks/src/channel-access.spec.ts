import { describe, expect, it } from "vitest";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  channelAccessReach,
  channelAccessRowLine,
  channelAccessSummaryLine,
  compareChannelAccessKinds,
  describeChannelAccess,
  isEmptyChannelAccessChoice,
  matchesCategoryAccess,
  selectChannelAccessOptions,
} from "./channel-access";

const options = selectChannelAccessOptions([
  {
    entry: "tier:t1",
    kind: "tier",
    id: "t1",
    name: "Executive",
    color: null,
    tier_id: null,
    user_ids: ["u1", "u2"],
  },
  {
    entry: "role:r1",
    kind: "role",
    id: "r1",
    name: "Brothers",
    color: "#aa0000",
    tier_id: "t2",
    user_ids: ["u2", "u3"],
  },
  { entry: "role:r2", kind: "role", id: "r2", name: "Everyone", hidden: true },
  { entry: 4, kind: "role", id: "bad", name: "Dropped" },
]);

describe("selectChannelAccessOptions (#3702)", () => {
  it("keeps usable rows in order, fills what's missing, and carries hidden", () => {
    expect(options.map((option) => option.entry)).toEqual([
      "tier:t1",
      "role:r1",
      "role:r2",
    ]);
    expect(options[2]).toMatchObject({
      user_ids: [],
      color: null,
      hidden: true,
    });
    expect(options[0]).not.toHaveProperty("hidden");
    expect(selectChannelAccessOptions(undefined)).toEqual([]);
  });
});

describe("reading a list", () => {
  it("counts each person once across entries, including user:<id> (#8451)", () => {
    expect(channelAccessReach(["tier:t1", "role:r1"], options)).toBe(3);
    expect(
      channelAccessReach(["tier:t1", "user:u2", "user:u9"], options),
    ).toBe(3);
    expect(channelAccessReach(["user:u8", "user:u9"], options)).toBe(2);
  });

  it("says everyone, the President alone, or the names", () => {
    expect(describeChannelAccess(null, "see", options)).toBe(
      "Open to everyone",
    );
    expect(describeChannelAccess(null, "post", options)).toBe(
      "Everyone who can see it",
    );
    expect(describeChannelAccess([], "see", options)).toBe(
      "Only the President",
    );
    expect(
      describeChannelAccess(["role:r1", "role:gone"], "see", options),
    ).toBe("Brothers, A removed role");
  });

  it("orders tiers before roles before a newer kind", () => {
    expect(["group", "role", "tier"].sort(compareChannelAccessKinds)).toEqual([
      "tier",
      "role",
      "group",
    ]);
  });

  it("matches a category by what the lists say, not their order", () => {
    const category = {
      who_can_see: ["role:r1", "tier:t1"],
      who_can_post: null,
    };
    expect(matchesCategoryAccess(["tier:t1", "role:r1"], null, category)).toBe(
      true,
    );
    expect(matchesCategoryAccess(null, null, category)).toBe(false);
    expect(matchesCategoryAccess(null, null, null)).toBe(false);
    expect(isEmptyChannelAccessChoice([])).toBe(true);
    expect(isEmptyChannelAccessChoice(null)).toBe(false);
  });
});

describe("the words for open and protected (Paul, 2026-11-30)", () => {
  // Every member holds the hidden Everyone role, so it names the chapter.
  const chapter = selectChannelAccessOptions([
    {
      entry: "tier:t1",
      kind: "tier",
      id: "t1",
      name: "Exec",
      user_ids: ["u1"],
    },
    {
      entry: "role:r1",
      kind: "role",
      id: "r1",
      name: "Actives",
      user_ids: ["u1", "u2"],
    },
    {
      entry: "role:r2",
      kind: "role",
      id: "r2",
      name: "Officers",
      user_ids: ["u1"],
    },
    {
      entry: "role:all",
      kind: "role",
      id: "all",
      name: "Everyone",
      user_ids: ["u1", "u2", "u3"],
      hidden: true,
    },
  ]);

  it("offers open or only the chosen roles, on both questions", () => {
    expect(CHANNEL_ACCESS_MODE_LABELS.see).toEqual({
      everyone: "Open to everyone",
      chosen: "Only chosen roles",
    });
    expect(CHANNEL_ACCESS_MODE_LABELS.post.chosen).toBe("Only chosen roles");
  });

  it("says an open channel reaches the whole chapter", () => {
    expect(channelAccessSummaryLine("see", null, chapter, true)).toBe(
      "3 people · the whole chapter, alumni included.",
    );
    expect(channelAccessSummaryLine("see", null, chapter, false)).toBe(
      "The whole chapter, alumni included.",
    );
    expect(channelAccessSummaryLine("post", null, chapter, true)).toBe(
      "Everyone who can see it can post.",
    );
  });

  it("says a protected channel reaches nobody else", () => {
    expect(
      channelAccessSummaryLine("see", ["tier:t1", "role:r1"], chapter, true),
    ).toBe("2 people · nobody else sees it. The President always can.");
    expect(channelAccessSummaryLine("post", ["role:r2"], chapter, true)).toBe(
      "1 person · nobody else posts. The President always can.",
    );
    expect(channelAccessSummaryLine("see", ["role:r1"], chapter, false)).toBe(
      "The President always can.",
    );
  });

  it("asks for an entry in the app's own verb while the list is empty", () => {
    expect(channelAccessSummaryLine("see", [], chapter, true)).toBe(
      "Add a tier or role. Until you do, only the President can see it.",
    );
    expect(
      channelAccessSummaryLine("post", [], chapter, true, { addVerb: "Pick" }),
    ).toBe("Pick a tier or role. Until you do, only the President can post.");
  });

  it("keeps a document's own sentences (#5216)", () => {
    const lines = {
      everyone: "Whoever can see Exec can see it.",
      always: "The President and whoever uploaded it can always see it.",
    };
    expect(channelAccessSummaryLine("see", null, chapter, true, lines)).toBe(
      lines.everyone,
    );
    expect(
      channelAccessSummaryLine("see", ["role:r2"], chapter, true, lines),
    ).toBe(`1 person · nobody else sees it. ${lines.always}`);
  });

  it("names the roles on a channel's row instead of counting them", () => {
    expect(channelAccessRowLine(null, null, chapter)).toBe(
      "Open: everyone sees and posts",
    );
    expect(channelAccessRowLine(["tier:t1", "role:r1"], null, chapter)).toBe(
      "Only Exec, Actives",
    );
    expect(channelAccessRowLine(["role:r1"], ["role:r2"], chapter)).toBe(
      "Only Actives · Officers post",
    );
    expect(channelAccessRowLine(null, ["role:r2"], chapter)).toBe(
      "Open · Officers post",
    );
    expect(channelAccessRowLine(null, [], chapter)).toBe(
      "Open · only the President posts",
    );
    expect(channelAccessRowLine([], null, chapter)).toBe("Only the President");
  });
});

import { describe, expect, it } from "vitest";
import {
  arrangeEntries,
  categoryMovedAnnouncement,
  channelPlace,
  moveChannelEntry,
  movedAnnouncement,
  placeCategory,
  putCategoryBack,
  putChannelBack,
  type ArrangeChannelInput,
} from "./channel-arrange";

function channel(
  id: string,
  category_id: string | null,
  display_order?: number,
  type = "PUBLIC",
): ArrangeChannelInput {
  return {
    id,
    name: id,
    type,
    category_id,
    ...(display_order === undefined ? {} : { display_order }),
  };
}

const CATEGORIES = [
  { id: "exec", name: "Exec" },
  { id: "social", name: "Social" },
];

const CHANNELS = [
  channel("general", null, 1),
  channel("announcements", null, 0),
  channel("board", "exec"),
  channel("chapter-audit", null),
  channel("dm-a-b", null, undefined, "DM"),
];

function keys(entries: ReturnType<typeof arrangeEntries>) {
  return entries.map((e) => (e.kind === "heading" ? `[${e.label}]` : e.name));
}

describe("arrangeEntries (#3838)", () => {
  it("lists the default group, then each category, empty ones too, in the chapter's order", () => {
    expect(keys(arrangeEntries(CHANNELS, CATEGORIES))).toEqual([
      "[Channels]",
      "announcements",
      "general",
      "[Exec]",
      "board",
      "[Social]",
    ]);
  });
});

describe("moveChannelEntry", () => {
  const entries = arrangeEntries(CHANNELS, CATEGORIES);

  it("reorders inside a section and saves that section", () => {
    const moved = moveChannelEntry(entries, 2, 1)!;
    expect(keys(moved.entries).slice(0, 3)).toEqual([
      "[Channels]",
      "general",
      "announcements",
    ]);
    expect(moved.write).toEqual({
      category_id: null,
      channel_ids: ["general", "announcements"],
    });
  });

  it("moves a row into another category, including an empty one", () => {
    const moved = moveChannelEntry(entries, 1, 5)!;
    expect(keys(moved.entries)).toEqual([
      "[Channels]",
      "general",
      "[Exec]",
      "board",
      "[Social]",
      "announcements",
    ]);
    expect(moved.write).toEqual({
      category_id: "social",
      channel_ids: ["announcements"],
    });
  });

  it("never lands above the first heading, and a drop in place writes nothing", () => {
    expect(moveChannelEntry(entries, 1, 0)).toBeNull();
    expect(moveChannelEntry(entries, 2, 2)).toBeNull();
    expect(moveChannelEntry(entries, 0, 3)).toBeNull();
  });

  it("announces the new place", () => {
    const moved = moveChannelEntry(entries, 1, 3)!;
    expect(movedAnnouncement(moved)).toBe(
      "announcements moved to 1 of 2 in Exec",
    );
  });

  // The categories are the older copy: "rush" has one they don't have yet.
  it("saves no channel as in no category for a category it doesn't have yet", () => {
    const stale = arrangeEntries(
      [...CHANNELS, channel("rush", "new-category", 0)],
      CATEGORIES,
    );
    expect(keys(stale).slice(0, 4)).toEqual([
      "[Channels]",
      "announcements",
      "rush",
      "general",
    ]);
    expect(moveChannelEntry(stale, 3, 1)!.write).toEqual({
      category_id: null,
      channel_ids: ["general", "announcements"],
    });
    expect(moveChannelEntry(stale, 2, 1)).toBeNull();
    expect(moveChannelEntry(stale, 2, 5)!.write).toEqual({
      category_id: "exec",
      channel_ids: ["board", "rush"],
    });
  });
});

describe("putChannelBack", () => {
  const five = [
    channel("a", null, 0),
    channel("b", null, 1),
    channel("c", null, 2),
    channel("board", "exec", 0),
    channel("minutes", "exec", 1),
  ];
  /** The list once `id` is under `category_id`, at `display_order`. */
  const after = (...moved: ReturnType<typeof channel>[]) =>
    arrangeEntries(
      [
        ...five.filter((each) => !moved.some((one) => one.id === each.id)),
        ...moved,
      ],
      CATEGORIES,
    );
  const was = (id: string) =>
    channelPlace(arrangeEntries(five, CATEGORIES), id)!;

  it("puts a channel back in its old category, above what it was above", () => {
    expect(putChannelBack(after(channel("a", "exec", 5)), was("a"))).toEqual({
      category_id: null,
      channel_ids: ["a", "b", "c"],
    });
    expect(
      putChannelBack(after(channel("minutes", null, 5)), was("minutes")),
    ).toEqual({ category_id: "exec", channel_ids: ["board", "minutes"] });
  });

  it("leaves what someone else has moved since where they put it", () => {
    // "b", which came next, went to Social, and "c" went first.
    const now = after(
      channel("a", "exec", 5),
      channel("b", "social", 0),
      channel("c", null, 0),
    );
    expect(putChannelBack(now, was("a"))!.channel_ids).toEqual(["a", "c"]);
  });

  it("has nothing to put back once the channel or its category is gone", () => {
    const gone = arrangeEntries(
      five.filter((each) => each.id !== "a"),
      CATEGORIES,
    );
    expect(putChannelBack(gone, was("a"))).toBeNull();
    const noExec = arrangeEntries(five, [{ id: "social", name: "Social" }]);
    expect(putChannelBack(noExec, was("board"))).toBeNull();
  });
});

describe("placeCategory", () => {
  const named = (...ids: string[]) => ids.map((id) => ({ id, name: `${id}s` }));
  const ALL = named("a", "b", "c", "d");
  const place = (id: string, at: number, drawn?: string[]) =>
    placeCategory(ALL, id, at, drawn)?.ids ?? null;

  it("moves a category to a place among the others", () => {
    expect(place("a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(place("d", 0)).toEqual(["d", "a", "b", "c"]);
    expect(place("a", 3)).toEqual(["b", "c", "d", "a"]);
  });

  it("keeps the place of a category the list isn't showing", () => {
    // "b" is hidden: the list draws a, c, d.
    const drawn = ["a", "c", "d"];
    expect(place("a", 1, drawn)).toEqual(["b", "c", "a", "d"]);
    expect(place("d", 1, drawn)).toEqual(["a", "b", "d", "c"]);
    // Last of the ones drawn, not after every hidden one.
    expect(place("a", 1, ["a", "b"])).toEqual(["b", "a", "c", "d"]);
  });

  it("refuses its own place, one past the ends, and one it can't see", () => {
    expect(place("b", 1)).toBeNull();
    // Its own place among the ones drawn, with a hidden one beside it.
    expect(place("a", 0, ["a", "c"])).toBeNull();
    expect(place("a", -1)).toBeNull();
    expect(place("a", 4)).toBeNull();
    expect(place("missing", 1)).toBeNull();
    expect(placeCategory(named("a"), "a", 1)).toBeNull();
  });

  it("is announced by its new place", () => {
    expect(categoryMovedAnnouncement(placeCategory(ALL, "a", 1)!)).toBe(
      "as moved to 2 of 4 categories",
    );
  });

  it("goes back above the first that came after it and is still there", () => {
    const back = (...now: string[]) => putCategoryBack(named(...now), "b", ALL);
    expect(back("a", "c", "d", "b")).toEqual(["a", "b", "c", "d"]);
    expect(back("d", "b", "a")).toEqual(["b", "d", "a"]);
    expect(back("b", "a")).toEqual(["a", "b"]);
    expect(back("a", "c")).toBeNull();
  });
});

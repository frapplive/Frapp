import { describe, expect, it } from "vitest";
import {
  CATEGORY_NAME_MAX,
  CHAPTER_CHANNELS_WORDS,
  categoryNameProblem,
  categoryRenameUnmet,
  channelTree,
  movedIds,
  type ChapterCategoryRow,
  type ChapterChannelRow,
} from "./chapter-channels";

const channel = (
  id: string,
  name: string,
  extra: Partial<ChapterChannelRow> = {},
): ChapterChannelRow => ({ id, name, type: "PUBLIC", ...extra });

const CATEGORIES: ChapterCategoryRow[] = [
  { id: "k2", name: "Committees", display_order: 0 },
  { id: "k1", name: "Social", display_order: 1 },
  { id: "k3", name: "Empty", display_order: 2 },
];

describe("channelTree", () => {
  it("puts no category first, the categories in the server's order, then System", () => {
    const sections = channelTree(
      [
        channel("c1", "zeta"),
        channel("c2", "alpha"),
        channel("c3", "parties", { category_id: "k1" }),
        channel("c4", "philanthropy", { category_id: "k2" }),
        channel("c5", "gone", { category_id: "deleted" }),
      ],
      CATEGORIES,
    );
    expect(sections.map((section) => section.title)).toEqual([
      CHAPTER_CHANNELS_WORDS.noCategory,
      "Committees",
      "Social",
      "Empty",
    ]);
    // A to Z inside a section, and a channel whose category is gone falls to No category.
    expect(sections[0]!.channels.map((c) => c.name)).toEqual([
      "alpha",
      "gone",
      "zeta",
    ]);
    expect(sections[3]!.channels).toEqual([]);
  });

  it("sorts by the chapter's drag order before the name", () => {
    const [section] = channelTree(
      [
        channel("c1", "alpha", { display_order: 2 }),
        channel("c2", "beta", { display_order: 1 }),
      ],
      [],
    );
    expect(section!.channels.map((c) => c.name)).toEqual(["beta", "alpha"]);
  });

  it("leaves no empty No category section", () => {
    const sections = channelTree(
      [channel("c3", "parties", { category_id: "k1" })],
      CATEGORIES,
    );
    expect(sections[0]!.title).toBe("Committees");
  });
});

describe("movedIds", () => {
  it("moves one id to another's place", () => {
    expect(movedIds(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(movedIds(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  it("leaves the list alone for a place outside it", () => {
    expect(movedIds(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});

describe("category names", () => {
  it("refuses a name past the API's limit", () => {
    expect(categoryNameProblem("x".repeat(CATEGORY_NAME_MAX))).toBeNull();
    expect(categoryNameProblem("x".repeat(CATEGORY_NAME_MAX + 1))).toBe(
      CHAPTER_CHANNELS_WORDS.nameTooLong(CATEGORY_NAME_MAX),
    );
  });

  it("greys a rename until the name is new and not blank", () => {
    expect(categoryRenameUnmet("  ", "Social")).toBe(
      CHAPTER_CHANNELS_WORDS.nameFirst,
    );
    expect(categoryRenameUnmet(" Social ", "Social")).toBe(
      CHAPTER_CHANNELS_WORDS.sameName,
    );
    expect(categoryRenameUnmet("Socials", "Social")).toBeNull();
  });
});

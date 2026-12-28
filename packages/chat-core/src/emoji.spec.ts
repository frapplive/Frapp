import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS } from "./emoji-data";
import {
  canonicalEmoji,
  EMOJI_COLUMNS,
  emojiKey,
  emojiLabel,
  emojiLines,
  emojiPickerSections,
} from "./emoji";
import { RECENT_EMOJI_LIMIT, parseRecentEmoji } from "./emoji-recent";

/** What a search finds, best first. */
function found(search: string): string[] {
  return emojiPickerSections(search).flatMap((section) => section.emojis);
}

describe("searching the picker", () => {
  it("finds an emoji by its name or a tag", () => {
    // The flame, whose name starts with the word, ranks first.
    expect(found("fire")[0]).toBe("🔥");
    expect(found("thumbs up").map(emojiKey)).toContain("👍");
  });

  it("needs every word typed, in any case", () => {
    expect(found("RED HEART")).toContain("❤️");
    expect(found("zzqx")).toEqual([]);
  });
});

describe("emojiPickerSections", () => {
  it("lists the frequent emoji, then every group", () => {
    const sections = emojiPickerSections("", { frequent: ["\u{1F389}"] });
    expect(sections.map((s) => s.name)).toEqual([
      "Frequently used",
      ...EMOJI_GROUPS.map((g) => g.name),
    ]);
    expect(sections[0]!.emojis).toEqual(["\u{1F389}"]);
    expect(emojiPickerSections("")[0]!.name).toBe(EMOJI_GROUPS[0]!.name);
  });

  it("shows every emoji that takes a tone in the member's tone", () => {
    const people = emojiPickerSections("", { tone: 5 }).find(
      (s) => s.name === "People & body",
    )!;
    expect(people.emojis).toContain("\u{1F44D}\u{1F3FF}");
    expect(people.emojis).not.toContain("\u{1F44D}\uFE0F");
    // Their frequent ones stay as they were used.
    const mine = emojiPickerSections("", { tone: 5, frequent: ["\u{1F44D}"] });
    expect(mine[0]!.emojis).toEqual(["\u{1F44D}"]);
  });

  it("puts a search's matches in one unnamed section, best first", () => {
    const [found, ...rest] = emojiPickerSections("thumbs up", { tone: 3 });
    expect(rest).toEqual([]);
    expect(found!.name).toBe("");
    expect(found!.emojis[0]).toBe("\u{1F44D}\u{1F3FD}");
    expect(emojiPickerSections("zzqx")).toEqual([]);
  });
});

describe("emojiLabel", () => {
  it("names a toned emoji by its untoned name", () => {
    expect(emojiLabel("\u{1F44D}\u{1F3FD}")).toBe("thumbs up");
  });

  it("names an emoji in either spelling", () => {
    expect(emojiLabel("😂")).toBe("face with tears of joy");
    expect(emojiLabel("👍")).toBe(emojiLabel("👍\uFE0F"));
    expect(emojiLabel("x")).toBeUndefined();
  });
});

describe("parseRecentEmoji", () => {
  it("reads at most the limit", () => {
    const many = Array.from({ length: RECENT_EMOJI_LIMIT + 1 }, (_, i) =>
      String.fromCodePoint(0x1f600 + i),
    );
    expect(parseRecentEmoji(many.join(" "))).toEqual(
      many.slice(0, RECENT_EMOJI_LIMIT),
    );
  });

  it("reads a list as an older build stored it", () => {
    const list = ["👨‍👩‍👧‍👦", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "1️⃣", "🇺🇸", "❤️"];
    expect(parseRecentEmoji(list.join(" "))).toEqual(list);
  });

  it("keeps every emoji in the catalog, one at a time", () => {
    // ℹ️ is a letter to Unicode (U+2139 is Ll), and keycaps carry a digit.
    for (const group of EMOJI_GROUPS) {
      for (const entry of group.entries) {
        const emoji = entry.slice(0, entry.indexOf("|"));
        expect(parseRecentEmoji(emoji)).toEqual([emoji]);
      }
    }
  });

  it("drops anything that isn't an emoji, and a non-string", () => {
    expect(parseRecentEmoji("🔥 hello 🎉  42 🔥")).toEqual(["🔥", "🎉"]);
    expect(parseRecentEmoji(null)).toEqual([]);
    expect(parseRecentEmoji(7)).toEqual([]);
  });
});

describe("emojiLines", () => {
  it("lays each section out in its own lines, counting on through them", () => {
    const sections = emojiPickerSections("", { frequent: ["🔥", "🎉"] });
    const each = emojiLines(sections);
    expect(each).toHaveLength(sections.length);
    expect(each[0]).toMatchObject([{ start: 0, emojis: ["🔥", "🎉"] }]);
    expect(each[1]![0]!.start).toBe(2);
    expect(each[1]![1]!.start).toBe(2 + EMOJI_COLUMNS);
    const lines = each.flat();
    expect(lines.flatMap(({ emojis }) => emojis)).toEqual(
      sections.flatMap(({ emojis }) => emojis),
    );
    expect(new Set(lines.map(({ key }) => key)).size).toBe(lines.length);
  });
});

describe("canonicalEmoji", () => {
  it("hands back the spelling already in use, so a pick joins its chip", () => {
    // emojibase spells thumbs up with U+FE0F; the quick row does not.
    expect(canonicalEmoji("👍\uFE0F", ["👍", "🔥"])).toBe("👍");
  });

  it("keeps the picker's spelling for an emoji nobody has used", () => {
    expect(canonicalEmoji("🎉", ["👍"])).toBe("🎉");
  });
});

import { describe, expect, it } from "vitest";
import {
  emojiRanking,
  FREQUENT_EMOJI_HALF_LIFE_DAYS,
  FREQUENT_EMOJI_LIMIT,
  parseFrequentEmoji,
  quickReactionsFrom,
  rankFrequentEmoji,
  seedFromRecentEmoji,
  serializeFrequentEmoji,
  withEmojiUse,
  type EmojiUse,
} from "./emoji-frequent";
import { QUICK_REACTIONS } from "./emoji-recent";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 3);
const PARTY = "\u{1F389}";
const FIRE = "\u{1F525}";
const HEART = "❤️";
const THUMBS = "\u{1F44D}";

function used(...uses: [string, number][]): EmojiUse[] {
  let list: EmojiUse[] = [];
  for (const [emoji, at] of uses) list = withEmojiUse(list, emoji, at);
  return list;
}

describe("frequent emoji", () => {
  it("ranks the most used first", () => {
    const list = used([PARTY, NOW], [FIRE, NOW], [FIRE, NOW], [HEART, NOW]);
    expect(rankFrequentEmoji(list, NOW)).toEqual([FIRE, HEART, PARTY]);
  });

  it("lets this week's emoji overtake one used a lot last month", () => {
    const month = NOW - 30 * DAY;
    const list = used(
      [PARTY, month],
      [PARTY, month],
      [PARTY, month],
      [FIRE, NOW - DAY],
      [FIRE, NOW],
    );
    expect(rankFrequentEmoji(list, NOW)).toEqual([FIRE, PARTY]);
    // A half-life later, one use counts half.
    const one = used([PARTY, NOW]);
    const later = NOW + FREQUENT_EMOJI_HALF_LIFE_DAYS * DAY;
    expect(withEmojiUse(one, PARTY, later)[0]!.score).toBeCloseTo(1.5);
  });

  it("counts two spellings of one emoji as one", () => {
    const list = used(["❤", NOW], [HEART, NOW]);
    expect(list).toHaveLength(1);
    expect(list[0]!.score).toBe(2);
    expect(list[0]!.emoji).toBe(HEART);
  });

  it("keeps a toned emoji apart from its untoned one", () => {
    const list = used([THUMBS, NOW], [`${THUMBS}\u{1F3FD}`, NOW]);
    expect(list).toHaveLength(2);
  });

  it("shows at most two lines of them", () => {
    let list: EmojiUse[] = [];
    for (let i = 0; i < 40; i += 1) {
      list = withEmojiUse(list, String.fromCodePoint(0x1f600 + i), NOW + i);
    }
    expect(rankFrequentEmoji(list, NOW + 40)).toHaveLength(
      FREQUENT_EMOJI_LIMIT,
    );
  });
});

describe("quick reactions", () => {
  it("are the four defaults for a new member", () => {
    expect(quickReactionsFrom([])).toEqual([...QUICK_REACTIONS]);
  });

  it("put the member's own first and top up from the defaults", () => {
    expect(quickReactionsFrom([PARTY, "\u{1F44D}️"])).toEqual([
      PARTY,
      "\u{1F44D}️",
      "\u{1F64F}",
      "✅",
    ]);
  });

  it("are the member's top four once they have four", () => {
    const mine = [PARTY, FIRE, HEART, "\u{1F602}", "\u{1F440}"];
    expect(quickReactionsFrom(mine)).toEqual(mine.slice(0, 4));
    expect(quickReactionsFrom(mine, 6)).toHaveLength(6);
  });
});

describe("seeding from the recents", () => {
  it("keeps their order, and a real use overtakes them", () => {
    const seeded = seedFromRecentEmoji([PARTY, FIRE, HEART], NOW);
    expect(rankFrequentEmoji(seeded, NOW)).toEqual([PARTY, FIRE, HEART]);
    const after = withEmojiUse(seeded, THUMBS, NOW);
    expect(rankFrequentEmoji(after, NOW)[0]).toBe(THUMBS);
  });
});

describe("stored frequent emoji", () => {
  it("round-trips", () => {
    const list = used([PARTY, NOW], [FIRE, NOW]);
    expect(parseFrequentEmoji(serializeFrequentEmoji(list))).toEqual(list);
  });

  it("drops what isn't one emoji with a score and a time", () => {
    const raw = JSON.stringify([
      [PARTY, 2, NOW],
      ["a paragraph of text", 5, NOW],
      [FIRE, "lots", NOW],
      [HEART, -1, NOW],
      [THUMBS, 1],
      [PARTY, 1, NOW],
      "nonsense",
    ]);
    expect(parseFrequentEmoji(raw)).toEqual([
      { emoji: PARTY, score: 2, at: NOW },
    ]);
  });

  it("reads nothing stored, or not JSON, as no list", () => {
    expect(parseFrequentEmoji(null)).toBeNull();
    expect(parseFrequentEmoji("{")).toBeNull();
    expect(parseFrequentEmoji('{"a":1}')).toBeNull();
  });
});

describe("emojiRanking", () => {
  it("hands back the same lists while what they hold is the same", () => {
    const ranking = emojiRanking(2);
    const uses = used([PARTY, NOW], [PARTY, NOW], [FIRE, NOW]);
    expect(ranking.frequent(uses)).toBe(ranking.frequent(uses));
    const quick = ranking.quick(uses);
    expect(quick).toEqual([PARTY, FIRE]);
    // Read afresh from storage: new uses, the same two emoji.
    expect(ranking.quick([...uses])).toBe(quick);
    const more = used([HEART, NOW], [HEART, NOW], [PARTY, NOW]);
    expect(ranking.quick(more)).toEqual([HEART, PARTY]);
  });
});

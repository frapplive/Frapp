import { describe, expect, it } from "vitest";
import {
  CHAT_BACKGROUND_KEYS,
  channelTakesBackground,
  HANUKKAH_FIRST_CANDLE,
  hanukkahCandles,
  hanukkahFlairCandles,
  holidayFlairOn,
  isHolidaySeason,
  seasonalChapterDefault,
  withHanukkah,
  withHolidaySeason,
} from "./chat-backgrounds";

it("only a chapter's own channel takes a background", () => {
  expect(channelTakesBackground({ type: "PUBLIC" })).toBe(true);
  for (const type of ["DM", "GROUP_DM", "COUNCIL_JOB", "COUNCIL_ANNOUNCEMENTS"])
    expect(channelTakesBackground({ type })).toBe(false);
});

/** The Holiday season (#6149): Dec 1 to 26 in the viewer's own local date. */
describe("isHolidaySeason", () => {
  // Local-time constructors: the season is the viewer's own calendar day.
  const day = (month: number, date: number, hour = 12) =>
    new Date(2026, month, date, hour);

  it("starts at the first minute of Dec 1", () => {
    expect(isHolidaySeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(isHolidaySeason(new Date(2026, 11, 1, 0, 0))).toBe(true);
  });

  it("runs through the last minute of Dec 26 and ends on its own on Dec 27", () => {
    expect(isHolidaySeason(new Date(2026, 11, 26, 23, 59))).toBe(true);
    expect(isHolidaySeason(new Date(2026, 11, 27, 0, 0))).toBe(false);
  });

  it("comes back every year", () => {
    expect(isHolidaySeason(new Date(2027, 11, 15))).toBe(true);
    expect(isHolidaySeason(day(6, 4))).toBe(false);
  });
});

describe("withHolidaySeason", () => {
  // Out of Hanukkah (Dec 4 to 12, 2026), so Holiday stays evergreen.
  const inSeason = new Date(2026, 11, 20);
  const after = new Date(2026, 11, 28);
  const plainDefault = {
    background: "plain",
    source: "chapter" as const,
    holiday_season: true,
  };

  it("shows Holiday for a Plain chapter default in the season", () => {
    expect(withHolidaySeason(plainDefault, inSeason).background).toBe(
      "holiday",
    );
  });

  it("is Plain again after the season", () => {
    expect(withHolidaySeason(plainDefault, after).background).toBe("plain");
  });

  it("keeps a chosen background, a channel's own Plain, and a DM", () => {
    expect(
      withHolidaySeason({ ...plainDefault, background: "midnight" }, inSeason)
        .background,
    ).toBe("midnight");
    expect(
      withHolidaySeason({ ...plainDefault, source: "channel" }, inSeason)
        .background,
    ).toBe("plain");
    expect(
      withHolidaySeason({ ...plainDefault, source: "none" }, inSeason)
        .background,
    ).toBe("plain");
  });

  it("stays Plain where an officer turned the season off", () => {
    expect(
      withHolidaySeason({ ...plainDefault, holiday_season: false }, inSeason)
        .background,
    ).toBe("plain");
  });

  it("previews a Plain chapter default as Holiday in the season, for the pickers", () => {
    const plain = { background: "plain", holiday_season: true };
    expect(seasonalChapterDefault(plain, inSeason)).toBe("holiday");
    expect(seasonalChapterDefault(plain, after)).toBe("plain");
    expect(
      seasonalChapterDefault({ ...plain, holiday_season: false }, inSeason),
    ).toBe("plain");
    expect(seasonalChapterDefault(undefined, inSeason)).toBeUndefined();
  });

  it("shows the flair in the season while the switch is on, whatever the background", () => {
    expect(holidayFlairOn({ holiday_season: true }, inSeason)).toBe(true);
    expect(holidayFlairOn({ holiday_season: true }, after)).toBe(false);
    expect(holidayFlairOn({ holiday_season: false }, inSeason)).toBe(false);
    // Not until the chapter's setting has loaded.
    expect(holidayFlairOn(undefined, inSeason)).toBe(false);
  });

  it("keeps Holiday selectable by hand all year", () => {
    expect(CHAT_BACKGROUND_KEYS).toContain("holiday");
  });
});

/** Hanukkah (#6521): a menorah lit night by night and a blue-and-silver background. */
describe("Hanukkah", () => {
  it("pins the first-candle evening of every year in the table (Hebcal, 2026-12-01)", () => {
    expect(HANUKKAH_FIRST_CANDLE).toEqual({
      2026: [11, 4],
      2027: [11, 24],
      2028: [11, 12],
      2029: [11, 1],
      2030: [11, 20],
      2031: [11, 9],
      2032: [10, 27],
      2033: [11, 16],
      2034: [11, 6],
      2035: [11, 25],
    });
  });

  it("lights one more candle each date from Dec 4, 2026, all eight on the last two", () => {
    const counts = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((d) =>
      hanukkahCandles(new Date(2026, 11, d, 12)),
    );
    expect(counts).toEqual([null, 1, 2, 3, 4, 5, 6, 7, 8, 8, null]);
  });

  it("goes by the viewer's local calendar day, from its first minute to its last", () => {
    expect(hanukkahCandles(new Date(2026, 11, 3, 23, 59))).toBeNull();
    expect(hanukkahCandles(new Date(2026, 11, 4, 0, 0))).toBe(1);
    expect(hanukkahCandles(new Date(2026, 11, 12, 23, 59))).toBe(8);
    expect(hanukkahCandles(new Date(2026, 11, 13, 0, 0))).toBeNull();
  });

  it("crosses New Year when it falls late (2027 runs Dec 24 to Jan 1)", () => {
    expect(hanukkahCandles(new Date(2027, 11, 24))).toBe(1);
    expect(hanukkahCandles(new Date(2027, 11, 31))).toBe(8);
    expect(hanukkahCandles(new Date(2028, 0, 1))).toBe(8);
    expect(hanukkahCandles(new Date(2028, 0, 2))).toBeNull();
  });

  it("starts in November when it falls early (2032)", () => {
    expect(hanukkahCandles(new Date(2032, 10, 27))).toBe(1);
  });

  it("is off in a year past the table", () => {
    expect(hanukkahCandles(new Date(2036, 11, 15))).toBeNull();
  });

  const on = { holiday_season: true };
  const off = { holiday_season: false };

  it("puts the menorah in the holly's place on its dates while the switch is on", () => {
    expect(hanukkahFlairCandles(on, new Date(2026, 11, 6))).toBe(3);
    // Dec 13 to 26: the holly again.
    expect(hanukkahFlairCandles(on, new Date(2026, 11, 13))).toBeNull();
    expect(holidayFlairOn(on, new Date(2026, 11, 13))).toBe(true);
    // The switch turns it off with the rest.
    expect(hanukkahFlairCandles(off, new Date(2026, 11, 6))).toBeNull();
    expect(hanukkahFlairCandles(undefined, new Date(2026, 11, 6))).toBeNull();
  });

  it("keeps the flair on for Hanukkah's dates past Dec 26", () => {
    expect(holidayFlairOn(on, new Date(2027, 11, 30))).toBe(true);
    expect(hanukkahFlairCandles(on, new Date(2027, 11, 30))).toBe(7);
    expect(holidayFlairOn(off, new Date(2027, 11, 30))).toBe(false);
  });

  const plainDefault = {
    background: "plain",
    source: "chapter" as const,
    holiday_season: true,
  };
  const paint = (resolved: typeof plainDefault, now: Date) =>
    withHanukkah(withHolidaySeason(resolved, now), now);

  it("draws a Plain default's seasonal Holiday, and a chapter's picked Holiday, as Hanukkah", () => {
    const night = new Date(2026, 11, 8);
    expect(paint(plainDefault, night)).toBe("hanukkah");
    expect(paint({ ...plainDefault, background: "holiday" }, night)).toBe(
      "hanukkah",
    );
    expect(
      seasonalChapterDefault(
        { background: "plain", holiday_season: true },
        night,
      ),
    ).toBe("hanukkah");
  });

  it("goes back to evergreen Holiday from Dec 13 to 26", () => {
    expect(paint(plainDefault, new Date(2026, 11, 13))).toBe("holiday");
    expect(paint(plainDefault, new Date(2026, 11, 26))).toBe("holiday");
  });

  it("swaps a Plain default for Hanukkah's dates past Dec 26", () => {
    expect(paint(plainDefault, new Date(2027, 11, 28))).toBe("hanukkah");
    expect(paint(plainDefault, new Date(2028, 0, 2))).toBe("plain");
  });

  it("leaves other choices, a channel's own Holiday and a DM alone", () => {
    const night = new Date(2026, 11, 8);
    expect(paint({ ...plainDefault, background: "midnight" }, night)).toBe(
      "midnight",
    );
    expect(
      paint(
        { ...plainDefault, background: "holiday", source: "channel" } as never,
        night,
      ),
    ).toBe("holiday");
    expect(paint({ ...plainDefault, source: "none" } as never, night)).toBe(
      "plain",
    );
  });

  it("is off with the season switch", () => {
    const night = new Date(2026, 11, 8);
    expect(paint({ ...plainDefault, holiday_season: false }, night)).toBe(
      "plain",
    );
    expect(
      paint(
        { ...plainDefault, background: "holiday", holiday_season: false },
        night,
      ),
    ).toBe("holiday");
  });
});

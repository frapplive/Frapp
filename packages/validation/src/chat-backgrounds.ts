/**
 * Chat backgrounds (#3973): the keys a chapter default or a channel override
 * may hold. The database CHECK constraints in
 * `supabase/migrations/20261110235500_chat_backgrounds.sql` mirror this list.
 * How each one looks lives in `@repo/theme` (`chat-backgrounds.ts`); this is
 * only the contract the API validates against.
 */
import { isDirectChannel } from "./chat-notification-defaults";

export const CHAT_BACKGROUND_BUILT_INS = [
  "plain",
  "gold-glow",
  "midnight",
  "game-day",
  "letters",
  "holiday",
] as const;
export type ChatBackgroundBuiltIn = (typeof CHAT_BACKGROUND_BUILT_INS)[number];

/** An uploaded chapter photo, stored beside the key as a `branding` path. */
export const CHAT_BACKGROUND_PHOTO = "photo" as const;

export const CHAT_BACKGROUND_KEYS = [
  ...CHAT_BACKGROUND_BUILT_INS,
  CHAT_BACKGROUND_PHOTO,
] as const;
export type ChatBackgroundKey = (typeof CHAT_BACKGROUND_KEYS)[number];

/**
 * What a background may draw as: a stored key, or `hanukkah`, which chapter
 * Holiday draws on Hanukkah's dates (#6521, `withHanukkah`). Never stored.
 */
export type ChatBackgroundPaintKey = ChatBackgroundKey | "hanukkah";

export const CHAT_BACKGROUND_LABELS: Record<ChatBackgroundKey, string> = {
  plain: "Plain",
  "gold-glow": "Gold glow",
  midnight: "Midnight",
  "game-day": "Game day",
  letters: "Letters",
  holiday: "Holiday",
  photo: "Photo",
};

/**
 * The line under every background picker, on web and mobile: why a photo is
 * safe to read over, and how it is answerable (the line it posts in chat can
 * be reported like any other). One line at phone width (#5581).
 */
export const CHAT_BACKGROUND_PHOTO_NOTE =
  "Dimmed and blurred. Setting one posts a line anyone can report.";

/** The inherit swatch's label: "(photo)" when the default is a photo it previews as plain. */
export function chatBackgroundDefaultLabel(
  chapterDefault: string | null | undefined,
): string {
  return chapterDefault === CHAT_BACKGROUND_PHOTO
    ? "Chapter default (photo)"
    : "Chapter default";
}

/**
 * Whether a channel can have its own background at all: never a DM or group
 * DM (always plain), the audit log (system-write only, #3909) or an archived
 * channel. The API refuses a set on any of them, and announces a photo
 * default only in a channel that passes; the clients offer the picker only
 * where it passes (`canSetChannelBackground` in `@repo/hooks`).
 */
export function channelTakesBackground(channel: {
  type?: string | null;
  is_audit_log?: boolean | null;
  archived_at?: string | null;
}): boolean {
  if (isDirectChannel({ type: channel.type ?? "" })) return false;
  return !channel.is_audit_log && !channel.archived_at;
}

export function isChatBackgroundKey(
  value: unknown,
): value is ChatBackgroundKey {
  return (
    typeof value === "string" &&
    (CHAT_BACKGROUND_KEYS as readonly string[]).includes(value)
  );
}

/**
 * The Holiday season (#6149): from December 1 to December 26, in the viewer's
 * own local date, a chapter whose default is Plain shows Holiday instead,
 * unless an officer turned the season off for the chapter
 * (`holiday_season: false`). A channel or a chapter that chose its own
 * background keeps it, and a DM stays plain. Computed from the date, so the
 * season starts and ends with no deploy and no write. Hanukkah's dates
 * (#6521, `hanukkahCandles`) swap it too, even outside this window.
 */
export const HOLIDAY_SEASON = {
  /** 0-based, as `Date#getMonth` counts. */
  month: 11,
  firstDay: 1,
  lastDay: 26,
} as const;

/** Whether `date`, read in its own local time zone, falls in the season. */
export function isHolidaySeason(date: Date): boolean {
  return (
    date.getMonth() === HOLIDAY_SEASON.month &&
    date.getDate() >= HOLIDAY_SEASON.firstDay &&
    date.getDate() <= HOLIDAY_SEASON.lastDay
  );
}

/**
 * Hanukkah's first-candle evening (25 Kislev's eve) by Gregorian year (#6521,
 * Winston 2026-12-01), as `[month (0-based), day]`. Source: Hebcal's holiday
 * pages (https://www.hebcal.com/holidays/chanukah-2026 through
 * .../chanukah-2035, read 2026-12-01), cross-checked against the arithmetic
 * Hebrew calendar in Reingold & Dershowitz, *Calendrical Calculations*. Every
 * year agrees. A year past the table simply has no Hanukkah flair: extend it
 * before 2035's ends.
 */
export const HANUKKAH_FIRST_CANDLE: Readonly<
  Record<number, readonly [month: number, day: number]>
> = {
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
};

const DAY_MS = 86_400_000;

/** `date`'s local calendar day as a whole-day count (time of day and DST dropped). */
function localDayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/**
 * How many candles the menorah holds on `date`, read in its own local time
 * zone, or null outside Hanukkah. Hanukkah's days run from the first
 * candle's date through the last day, nine dates in all: one candle on the
 * first, one more each date after, and all eight on the last two. The
 * shamash, the helper candle, is lit every night and isn't counted. A window
 * can cross New Year (2027's ends Jan 1, 2028), so the previous year's entry
 * is checked too.
 */
export function hanukkahCandles(date: Date): number | null {
  const today = localDayNumber(date);
  for (const year of [date.getFullYear(), date.getFullYear() - 1]) {
    const first = HANUKKAH_FIRST_CANDLE[year];
    if (!first) continue;
    const since = today - localDayNumber(new Date(year, first[0], first[1]));
    if (since >= 0 && since <= 8) return Math.min(since + 1, 8);
  }
  return null;
}

/**
 * Whether the holidays are on by date alone: the Holiday season (Dec 1 to
 * 26) or Hanukkah, which can fall outside it (2027 runs Dec 24 to Jan 1,
 * 2032 starts Nov 27).
 */
function isHolidayDate(date: Date): boolean {
  return isHolidaySeason(date) || hanukkahCandles(date) !== null;
}

/**
 * Whether the season's flair shows (#6149, Winston 2026-11-27): a Santa hat
 * on the crest and on authors' photos, and holly after their names, all over
 * the app from Dec 1 to 26, and during Hanukkah (#6521), while the chapter's
 * season switch is on, whatever its background. Off until the chapter's setting has loaded, so it never
 * flashes on for a chapter that turned it off.
 */
export function holidayFlairOn(
  chapterDefault: { holiday_season?: boolean } | null | undefined,
  now: Date,
): boolean {
  return (
    !!chapterDefault &&
    chapterDefault.holiday_season !== false &&
    isHolidayDate(now)
  );
}

/**
 * The candles on the menorah that takes the holly's place after authors'
 * names during Hanukkah (#6521), or null when the holly shows (or nothing
 * does). Null whenever the flair is off, so the season switch turns it off.
 */
export function hanukkahFlairCandles(
  chapterDefault: { holiday_season?: boolean } | null | undefined,
  now: Date,
): number | null {
  return holidayFlairOn(chapterDefault, now) ? hanukkahCandles(now) : null;
}

/** The officer switch's words, on web and the phone. */
export const HOLIDAY_SEASON_COPY = {
  label: "Holiday background this season",
  /**
   * One line (#5581): channels that follow a Plain chapter default show
   * Holiday; a channel that picked Plain itself keeps it.
   */
  description: "December 1–26 and Hanukkah, where the default is Plain",
  /** In place of the description when a flip didn't save (it flips back). */
  saveFailed: "Couldn't save. Try again.",
} as const;

/**
 * What the chapter default looks like right now, season and Hanukkah applied:
 * the key the channel pickers' "Chapter default" swatch previews, so it
 * matches what a channel that follows the default draws.
 */
export function seasonalChapterDefault<K extends string>(
  chapterDefault:
    { background: K; holiday_season?: boolean } | null | undefined,
  now: Date,
): K | "holiday" | "hanukkah" | undefined {
  if (!chapterDefault) return undefined;
  const seasonal = withHolidaySeason<{
    background: K | "holiday";
    source: "chapter";
    holiday_season?: boolean;
  }>({ ...chapterDefault, source: "chapter" }, now);
  return withHanukkah(seasonal, now);
}

/**
 * What a member sees, season applied: the API's resolved background with
 * Plain swapped for Holiday while the season (Dec 1 to 26, or Hanukkah's
 * dates) is on for this chapter. Only a
 * background that comes from the chapter default (`source: "chapter"`) is
 * swapped; a channel's own Plain was chosen, and a DM (`none`) stays plain.
 */
export function withHolidaySeason<
  T extends {
    background: string;
    source?: "channel" | "chapter" | "none";
    holiday_season?: boolean;
  },
>(resolved: T, now: Date): T {
  if (
    resolved.source === "chapter" &&
    resolved.background === "plain" &&
    resolved.holiday_season !== false &&
    isHolidayDate(now)
  ) {
    return { ...resolved, background: "holiday" };
  }
  return resolved;
}

/**
 * The paint key a resolved background draws with, Hanukkah applied (#6521):
 * during Hanukkah, Holiday from the chapter (the season's swap of a Plain
 * default, or a chapter that picked Holiday) draws the blue-and-silver
 * `hanukkah` paint while the season switch is on. A channel's own Holiday is
 * its choice and stays evergreen, as the season never touches it. Not a
 * stored key: the API never sees it. Call it on `withHolidaySeason`'s result.
 */
export function withHanukkah<
  T extends {
    background: string;
    source?: "channel" | "chapter" | "none";
    holiday_season?: boolean;
  },
>(resolved: T, now: Date): T["background"] | "hanukkah" {
  if (
    resolved.source === "chapter" &&
    resolved.background === "holiday" &&
    resolved.holiday_season !== false &&
    hanukkahCandles(now) !== null
  ) {
    return "hanukkah";
  }
  return resolved.background;
}

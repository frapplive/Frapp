import {
  addIsoDays,
  addIsoMonths,
  localIsoDate,
  monthGrid,
  parseBareDateLocalNoon,
} from "@repo/formatting";

/** The first and the last day that can be picked, `YYYY-MM-DD`. */
export type DayRange = { min?: string; max?: string };

/** What a day is drawn as: the strongest of what is true of it. */
export type DayIs = "outside" | "off" | "picked" | "today";

export type MonthDay = {
  day: string;
  number: number;
  is?: DayIs;
  picked: boolean;
  isToday: boolean;
  /** It is in the range that can be picked. */
  can: boolean;
};

/** `YYYY-MM-DD` as that day's noon, here. */
const noonOf = (day: string) => parseBareDateLocalNoon(day)!;

/**
 * The month that `cursor` is in: six weeks of seven, so it never changes
 * height, with the days either side of it readable and there to pick.
 */
export function monthOf(
  cursor: string,
  {
    value,
    today,
    min,
    max,
  }: DayRange & { value: string | null; today: string },
) {
  const anchor = noonOf(cursor);
  const month = anchor.getMonth();
  const year = anchor.getFullYear();
  const days = monthGrid(anchor).map((at): MonthDay => {
    const day = localIsoDate(at);
    const picked = day === value;
    const isToday = day === today;
    const can = !(min && day < min) && !(max && day > max);
    return {
      day,
      number: at.getDate(),
      picked,
      isToday,
      can,
      is: isToday
        ? "today"
        : picked
          ? "picked"
          : !can
            ? "off"
            : at.getMonth() !== month
              ? "outside"
              : undefined,
    };
  });
  return {
    name: anchor.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    }),
    weeks: Array.from({ length: 6 }, (_, week) =>
      days.slice(week * 7, week * 7 + 7),
    ),
    // A month with no day that can be picked can't be paged to.
    noEarlier:
      min !== undefined && localIsoDate(new Date(year, month, 0)) < min,
    noLater:
      max !== undefined && localIsoDate(new Date(year, month + 1, 1)) > max,
  };
}

/**
 * Where a key takes the day the keyboard is on: the arrows by a day and by a
 * week, Home and End to the week's ends, Page Up and Page Down by a month, and
 * with Shift by a year. Nothing for any other key.
 */
export function dayAfterKey(
  cursor: string,
  { key, shiftKey }: { key: string; shiftKey: boolean },
): string | undefined {
  const weekday = noonOf(cursor).getDay();
  const months = shiftKey ? 12 : 1;
  switch (key) {
    case "ArrowLeft":
      return addIsoDays(cursor, -1);
    case "ArrowRight":
      return addIsoDays(cursor, 1);
    case "ArrowUp":
      return addIsoDays(cursor, -7);
    case "ArrowDown":
      return addIsoDays(cursor, 7);
    case "Home":
      return addIsoDays(cursor, -weekday);
    case "End":
      return addIsoDays(cursor, 6 - weekday);
    case "PageUp":
      return addIsoMonths(cursor, -months);
    case "PageDown":
      return addIsoMonths(cursor, months);
    default:
      return undefined;
  }
}

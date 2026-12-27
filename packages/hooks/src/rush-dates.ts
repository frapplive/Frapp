import { localIsoDate } from "@repo/formatting";
import { formatRushDay, formatRushPastDay } from "@repo/validation";

/** Today on this device, YYYY-MM-DD. */
export function rushTodayKey(): string {
  return localIsoDate(new Date());
}

/**
 * `formatRushDay` inside a sentence: "Follow-up tomorrow". Weekdays and
 * months keep their capital.
 */
export function rushDayInSentence(day: string, today: string): string {
  return inSentence(formatRushDay(day, today));
}

/**
 * The day something was done, inside a sentence: "today", "Monday" within the
 * past week, else "January 25".
 */
export function rushPastDayInSentence(day: string, today: string): string {
  return inSentence(formatRushPastDay(day, today));
}

/** `rushPastDayInSentence` for a moment, as its day on this device. */
export function rushInstantInSentence(iso: string, today: string): string {
  return rushPastDayInSentence(localIsoDate(new Date(iso)), today);
}

function inSentence(said: string): string {
  return said === "Today" || said === "Yesterday" || said === "Tomorrow"
    ? said.toLowerCase()
    : said;
}

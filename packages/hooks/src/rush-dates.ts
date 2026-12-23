import { localIsoDate } from "@repo/formatting";
import { formatRushDay, formatRushPastDay } from "@repo/validation";

/**
 * `formatRushDay` inside a sentence: "Last contacted today", "Follow-up
 * tomorrow". Weekdays and months keep their capital.
 */
export function rushDayInSentence(day: string, today: string): string {
  return inSentence(formatRushDay(day, today));
}

/**
 * When something was done, as its day on this device, inside a sentence:
 * "today", "Monday" within the past week, else "January 25".
 */
export function rushInstantInSentence(iso: string, today: string): string {
  return inSentence(formatRushPastDay(localIsoDate(new Date(iso)), today));
}

function inSentence(said: string): string {
  return said === "Today" || said === "Yesterday" || said === "Tomorrow"
    ? said.toLowerCase()
    : said;
}

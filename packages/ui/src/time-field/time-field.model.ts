import {
  formatDueTimeLabel,
  parseTimeEntry,
  TIME_OF_DAY,
} from "@repo/formatting";

/**
 * A time is picked, never typed into a native input, and never locked to steps:
 * any minute can be. The pill reads it as a clock writes it ("6:30 PM").
 */
export type TimeFieldProps = {
  /** The picked time, `HH:mm` on the 24-hour clock, or `null`. */
  value: string | null;
  onChange: (time: string) => void;
  /** What the time is, for a screen reader: "Starts". Inside a `Field`, its label. */
  label?: string;
  /** What the dashed pill says while no time is picked: "Add a time". */
  placeholder?: string;
  /**
   * `HH:mm` where it opens while no time is picked: an end follows its start.
   * On web a bare typed hour is read nearest to it, too.
   */
  anchor?: string;
  disabled?: boolean;
};

/** Where a time opens with nothing to go by. */
export const EVENING = "19:00";

/** `HH:mm` (the shared shape) that is also a time a clock can show. */
function isClockTime(time: string | null | undefined): time is string {
  if (!time || !TIME_OF_DAY.test(time)) return false;
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours < 24 && minutes < 60;
}

/**
 * `HH:mm` as the time field writes it: "6:30 PM", "9:00 PM". The minutes are
 * always written, and never in the browser's or the phone's locale, so it reads
 * the same on web and on a phone set to the 24-hour clock, and web's list can be
 * matched against what is typed in English ("5p"). Empty for anything else.
 */
export function formatTimeLabel(time: string | null | undefined): string {
  if (!isClockTime(time)) return "";
  return formatDueTimeLabel(time, { minutes: "always" });
}

/** `HH:mm` on a fixed day, for a picker that takes a moment, or `null`. */
export function timeOnADay(time: string | null | undefined): Date | null {
  if (!isClockTime(time)) return null;
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return new Date(2023, 0, 1, hours, minutes);
}

/** Every quarter hour of the day, `00:00` to `23:45`. */
export const QUARTER_HOURS: readonly string[] = Array.from(
  { length: 96 },
  (_, index) =>
    `${String(Math.floor(index / 4)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
);

/** Letters and digits only, so "6:3", "630pm" and "6 30 PM" all compare. */
const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The times to offer for what was typed: the typed time itself first when it
 * reads as one ("648", "6:48 pm", "18:48", "noon"), on a quarter hour or not,
 * then every quarter hour whose label starts the same way. A bare hour has no AM
 * or PM, so it is read as whichever is nearer `anchor`, as Google Calendar's
 * time box does. Nothing typed offers the whole day.
 */
export function timeOptions(query: string, anchor?: string): string[] {
  const typed = squash(query);
  if (!typed) return [...QUARTER_HOURS];
  const parsed = parseTimeEntry(query, anchor);
  const matches = QUARTER_HOURS.filter(
    (time) =>
      time !== parsed &&
      (squash(formatTimeLabel(time)).startsWith(typed) ||
        squash(time).startsWith(typed)),
  );
  return parsed ? [parsed, ...matches] : matches;
}

/** The quarter hour at or before `time`: where the open list starts. */
export function quarterOf(time: string): string {
  if (!isClockTime(time)) return time;
  const [hours = "00", minutes = "00"] = time.split(":");
  const quarter = Math.floor(Number(minutes) / 15) * 15;
  return `${hours}:${String(quarter).padStart(2, "0")}`;
}

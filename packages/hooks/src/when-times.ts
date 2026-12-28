import { useState } from "react";
import { MESSAGE_MENU_WORDS, REMINDER_WORDS } from "@repo/validation";
import {
  pickedDayRange,
  SCHEDULE_COPY,
  scheduleAtParts,
  scheduleDayRange,
  scheduleParts,
  schedulePresets,
  scheduleTimeProblem,
  scheduleTimeWord,
  sendLaterPresets,
} from "./scheduled-message-times";
import {
  customReminderProblem,
  customReminderWord,
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  MESSAGE_REMINDER_PRESETS,
  messageReminderPresetTime,
} from "./use-message-reminders";

/**
 * One ready time: "Tomorrow at 9:00 AM". `at` is worked out as the row is
 * pressed, so "In 20 minutes" counts from the press.
 */
export type WhenPreset = { label: string; at: () => Date };

/** What a "when" asks: its words, its ready times and its limits. */
export type WhenTimes = {
  words: {
    /** What is being timed: "Send later", "Remind me". */
    title: string;
    /** The day and time's own title, where it differs: "Schedule message". */
    formTitle?: string;
    /** The row that opens a day and time of the member's own. */
    pick: string;
    date: string;
    time: string;
    /** The day and time's commit: "Schedule", "Set the reminder". */
    commit: string;
  };
  /** The name a ready time's press is recorded under. */
  track: string;
  /** The ready times, labelled as the menu opens, on the member's clock. */
  presets: (now: Date) => readonly WhenPreset[];
  /** Where the day and time open. */
  start: (now: Date) => Date;
  /** The first and last day that can be picked, as `YYYY-MM-DD`. */
  days: (now: Date) => { first: string; last: string };
  /**
   * Why a time can't be taken, said under it; null when it can. An empty
   * day or time arrives as an invalid date.
   */
  problem: (at: Date, now: Date) => string | null;
  /** The same in a few words: the grey commit's hover word. */
  word: (at: Date, now: Date) => string | null;
};

/** Takes the time. A promise that rejects keeps the day and time open. */
export type OnWhen = (at: Date) => Promise<void> | void;

/** Send later: an hour from the press, tomorrow at 9:00 AM, Monday at 9:00 AM. */
export const SEND_LATER_TIMES: WhenTimes = {
  words: {
    title: SCHEDULE_COPY.sendLater,
    formTitle: SCHEDULE_COPY.scheduleMessage,
    pick: SCHEDULE_COPY.pickDayAndTime,
    date: SCHEDULE_COPY.date,
    time: SCHEDULE_COPY.time,
    commit: SCHEDULE_COPY.schedule,
  },
  track: "send-later: preset label",
  presets: (now) =>
    sendLaterPresets(now).map((preset) => ({
      label: preset.label,
      at: () => preset.at,
    })),
  start: (now) => schedulePresets(now)[0].at,
  days: scheduleDayRange,
  problem: scheduleTimeProblem,
  word: scheduleTimeWord,
};

/** Remind me: up to a year out, opening where the Tomorrow preset lands. */
export const REMIND_TIMES: WhenTimes = {
  words: {
    title: REMINDER_WORDS.title,
    pick: MESSAGE_MENU_WORDS.remindPick,
    date: REMINDER_WORDS.day,
    time: REMINDER_WORDS.time,
    commit: REMINDER_WORDS.set,
  },
  track: "Remind me time",
  presets: () =>
    MESSAGE_REMINDER_PRESETS.map((preset) => ({
      label: preset.label,
      at: () => messageReminderPresetTime(preset.id),
    })),
  start: (now) => messageReminderPresetTime("tomorrow", now),
  days: (now) => pickedDayRange(now, MESSAGE_REMINDER_MAX_AHEAD_DAYS),
  problem: (at, now) =>
    Number.isNaN(at.getTime())
      ? REMINDER_WORDS.needsBoth
      : customReminderProblem(at, now),
  word: customReminderWord,
};

/**
 * The ready times as a menu's rows, a line, then the row to a day and time of
 * the member's own (`onOwn`). `opened` is when the menu opened, so "In an
 * hour" is an hour from then.
 */
export const whenEntries = ({
  times: { words, presets, track },
  opened,
  onPick,
  onOwn,
}: {
  times: WhenTimes;
  opened: Date;
  onPick: OnWhen;
  onOwn: () => void;
}) => [
  ...presets(opened).map(({ label, at }) => ({
    label,
    track,
    icon: "remind" as const,
    onSelect: () => void Promise.resolve(onPick(at())).catch(() => undefined),
  })),
  "separator" as const,
  {
    label: words.pick,
    track: "when-menu: pick",
    icon: "calendar" as const,
    // What it opens takes the focus.
    movesFocus: true,
    onSelect: onOwn,
  },
];

/**
 * A day and a time of the member's own, and why one can't be taken. Mount it
 * per opening, so each starts from `start`.
 */
export function useWhenForm({
  times: { words, start, days, problem, word },
  onPick,
  onDone,
}: {
  times: WhenTimes;
  onPick: OnWhen;
  /** The time was taken. */
  onDone: () => void;
}) {
  const [opened] = useState(() => {
    const now = new Date();
    return { ...scheduleParts(start(now)), days: days(now) };
  });
  const [date, setDate] = useState(opened.date);
  const [time, setTime] = useState(opened.time);
  const [pending, setPending] = useState(false);
  // Drawn again when a press finds the time has passed since the last draw.
  const [, redraw] = useState(0);
  const at = scheduleAtParts(date, time);
  const now = new Date();
  const found = problem(at, now);
  return {
    /** What `DayAndTime` draws. */
    fields: {
      labels: words,
      date,
      time,
      days: opened.days,
      anchor: opened.time,
      problem: found,
      onDate: setDate,
      onTime: setTime,
    },
    changed: date !== opened.date || time !== opened.time,
    pending,
    /** Why the commit can't be pressed yet. */
    unmet: found ? word(at, now) : null,
    take: () => {
      if (pending) return;
      // Counted again: the form may have stood open a while.
      if (problem(at, new Date())) {
        redraw((count) => count + 1);
        return;
      }
      setPending(true);
      // Whoever takes the time says why it couldn't; it stays to try again.
      void Promise.resolve(onPick(at))
        .then(onDone)
        .catch(() => undefined)
        .finally(() => setPending(false));
    },
  };
}

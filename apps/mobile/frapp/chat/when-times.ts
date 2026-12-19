import { addIsoDays, localIsoDate } from "@repo/formatting";
import {
  SCHEDULE_COPY,
  scheduleDayRange,
  schedulePresets,
  scheduleTimeProblem,
  scheduleTimeWord,
  sendLaterPresets,
} from "@repo/hooks/scheduled-message-times";
import {
  customReminderProblem,
  customReminderWord,
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  MESSAGE_REMINDER_PRESETS,
  messageReminderPresetTime,
} from "@repo/hooks/use-message-reminders";
import { MESSAGE_MENU_WORDS, REMINDER_WORDS } from "@repo/validation";
import type { WhenTimes } from "../ui/when-menu";

/**
 * Send later (R15Messages: "Press and hold the arrow"): web's three ready
 * times beside Send, in web's words, then a day and time of the member's
 * own, opening on tomorrow at 9:00 AM. The ready times are counted as the
 * menu opens, so "In an hour" is an hour from the press of Send.
 */
export const SEND_LATER_TIMES: WhenTimes = {
  words: {
    title: SCHEDULE_COPY.sendLater,
    formTitle: SCHEDULE_COPY.scheduleMessage,
    pick: SCHEDULE_COPY.pickDayAndTime,
    day: SCHEDULE_COPY.date,
    time: SCHEDULE_COPY.time,
    commit: SCHEDULE_COPY.schedule,
    failed: SCHEDULE_COPY.failed,
  },
  presets: (now) =>
    sendLaterPresets(now).map((preset) => ({
      label: preset.label,
      at: () => preset.at,
    })),
  start: (now) => schedulePresets(now)[0]!.at,
  days: scheduleDayRange,
  problem: scheduleTimeProblem,
  word: scheduleTimeWord,
};

/**
 * Remind me (#7038): web's reminder times, each worked out as it is
 * pressed, then a day and time of the member's own from tomorrow at 9:00
 * AM, where the Tomorrow preset lands, up to a year out.
 */
export const REMIND_TIMES: WhenTimes = {
  words: {
    title: REMINDER_WORDS.title,
    pick: MESSAGE_MENU_WORDS.remindPick,
    day: REMINDER_WORDS.day,
    time: REMINDER_WORDS.time,
    commit: REMINDER_WORDS.set,
  },
  presets: () =>
    MESSAGE_REMINDER_PRESETS.map((preset) => ({
      label: preset.label,
      at: () => messageReminderPresetTime(preset.id),
    })),
  start: (now) => messageReminderPresetTime("tomorrow", now),
  days: (now) => ({
    first: localIsoDate(now),
    last: addIsoDays(localIsoDate(now), MESSAGE_REMINDER_MAX_AHEAD_DAYS),
  }),
  problem: (at, now) =>
    Number.isNaN(at.getTime())
      ? REMINDER_WORDS.needsBoth
      : customReminderProblem(at, now),
  word: customReminderWord,
};

import {
  editRepeatDraft,
  monthlyByFor,
  monthlyChoices,
  pickRepeatEnd,
  pickRepeatPreset,
  REPEAT_DAY_NAMES,
  repeatCaption,
  repeatDays,
  repeatSummary,
  taskRepeatCaption,
  taskRepeatSummary,
  toggleRepeatDay,
  type MonthlyBy,
  type MonthlyChoice,
  type RepeatDraft,
  type RepeatEditSeries,
  type RepeatPreset,
  type WeekdayCode,
} from "@repo/validation";

/**
 * The repeats panel New event and New task share (R15Calendar, "Repeats,
 * opened": "Days are written out. The same small panel serves events and
 * tasks"; cutover 3A9, #7008), on web and the phone alike: Every N week or
 * month, the days written out, then how it ends. The rules are
 * `@repo/validation`'s `repeat-draft`, which today's forms use too; this
 * module only names the panel's parts and joins them to those rules.
 */

/** Whose repeat it is: an event's ends by a count or a day, a task's may never. */
export type RepeatOwner = "event" | "task";

/** The words the panel shows. */
export const REPEAT_PANEL_WORDS = {
  every: "Every",
  everyLabel: "How many",
  unit: "Repeats every",
  on: "On",
  ends: "Ends",
  endsOn: "End day",
  endsAfter: "How many times",
  times: (owner: RepeatOwner) => (owner === "event" ? "events" : "times"),
  stop: "Don't repeat",
} as const;

/** The unit picker's choices, "Does not repeat" first (7shifts, on the board's Mobbin note). */
export function repeatUnitChoices(
  interval: string,
): { value: RepeatPreset; label: string }[] {
  const many = interval.trim() !== "" && interval.trim() !== "1";
  return [
    { value: "NONE", label: "Does not repeat" },
    { value: "DAILY", label: many ? "days" : "day" },
    { value: "WEEKLY", label: many ? "weeks" : "week" },
    { value: "MONTHLY", label: many ? "months" : "month" },
  ];
}

/** How it ends: Never is a task's only (`spec/behavior/tasks.md`). */
export function repeatEndChoices(
  owner: RepeatOwner,
): { value: RepeatDraft["endKind"]; label: string }[] {
  return [
    ...(owner === "task" ? [{ value: "never" as const, label: "Never" }] : []),
    { value: "until", label: "On a day" },
    { value: "count", label: "After" },
  ];
}

/** The weekly days, Sunday first, written out, with whether each is on. */
export function repeatDayChips(
  draft: RepeatDraft,
  start: Date,
): { day: WeekdayCode; label: string; on: boolean }[] {
  const on = repeatDays(draft, start);
  return (Object.keys(REPEAT_DAY_NAMES) as WeekdayCode[]).map((day) => ({
    day,
    label: REPEAT_DAY_NAMES[day],
    on: on.includes(day),
  }));
}

/** What a monthly series can meet on, and which one is picked. */
export function repeatMonthly(
  draft: RepeatDraft,
  start: Date,
): { choices: MonthlyChoice[]; picked: MonthlyBy } {
  const choices = monthlyChoices(draft, start);
  return { choices, picked: monthlyByFor(draft, choices) };
}

/** Its two numbers take three digits, so that one too many can be told. */
export const REPEAT_TYPED_MAX = 999;

/** The draft after a press in the panel. */
export const repeatPanel = {
  unit: (draft: RepeatDraft, preset: RepeatPreset) =>
    pickRepeatPreset(draft, preset),
  interval: (draft: RepeatDraft, intervalInput: string) =>
    editRepeatDraft(draft, { intervalInput }),
  day: (draft: RepeatDraft, day: WeekdayCode, start: Date) =>
    toggleRepeatDay(draft, day, start),
  monthly: (draft: RepeatDraft, monthlyBy: MonthlyBy) =>
    editRepeatDraft(draft, { monthlyBy }),
  end: (draft: RepeatDraft, endKind: RepeatDraft["endKind"], start: Date) =>
    pickRepeatEnd(draft, endKind, start),
  count: (draft: RepeatDraft, countInput: string) =>
    editRepeatDraft(draft, { countInput }),
  until: (draft: RepeatDraft, until: string) =>
    editRepeatDraft(draft, { until }),
};

/** The pill's words: "Does not repeat", "Every week on Sunday". */
export function repeatPanelSummary(
  owner: RepeatOwner,
  draft: RepeatDraft,
  start: Date,
  series?: RepeatEditSeries,
): string {
  if (draft.preset === "NONE") return "Does not repeat";
  return owner === "task"
    ? taskRepeatSummary(draft, start)
    : repeatSummary(draft, start, series);
}

/** The line under the panel: how long it runs, or what to fix. */
export function repeatPanelCaption(
  owner: RepeatOwner,
  draft: RepeatDraft,
  start: Date,
  series?: RepeatEditSeries,
): { text: string; problem: boolean } | null {
  return owner === "task"
    ? taskRepeatCaption(draft, start)
    : repeatCaption(draft, start, series);
}

/** One line of the Repeats menu: a common repeat, or Custom. */
export interface RepeatMenuChoice {
  key: RepeatPreset | "CUSTOM";
  /** "Does not repeat", "Every week on Sunday", "Custom". */
  label: string;
  /**
   * What the form holds after this line is picked: the draft itself for the
   * line that is on, and for Custom unless it doesn't repeat yet (weekly).
   */
  draft: RepeatDraft;
  /** The line that says what the form holds now. */
  on: boolean;
}

/**
 * The Repeats menu (Paul, 2026-12-14: a small menu, never a sheet holding
 * another dropdown), as Apple Calendar and Google Calendar open Repeat: the
 * common repeats written out against the form's own day, then Custom, which
 * opens the whole panel in the same bubble. Each line's words are the row's
 * own (`repeatPanelSummary`), so a line picked reads the same on the row.
 * Custom is on when the form holds anything the common lines don't.
 */
export function repeatMenuChoices(
  owner: RepeatOwner,
  draft: RepeatDraft,
  start: Date,
  series?: RepeatEditSeries,
): RepeatMenuChoice[] {
  const now = repeatPanelSummary(owner, draft, start, series);
  // Each common line starts from a draft that doesn't repeat, so its words
  // are the plain repeat's, never the form's custom one.
  const plain = pickRepeatPreset(draft, "NONE");
  const presets: RepeatPreset[] = ["NONE", "DAILY", "WEEKLY", "MONTHLY"];
  const common = presets.map((preset) => {
    const next = pickRepeatPreset(plain, preset);
    const label = repeatPanelSummary(owner, next, start, series);
    // The row's words say only the pattern, so a line is the form's own
    // only when its end is the plain line's too: "every Monday, 5 times"
    // is Custom, never a tick on "Every Monday" whose pick would quietly
    // make it 13.
    const on =
      label === now &&
      (preset === "NONE" ||
        (draft.endKind === next.endKind &&
          draft.countInput === next.countInput &&
          draft.until === next.until));
    // The line that is on keeps the form as it is: picking it again
    // changes nothing (a stored series stays untouched).
    return { key: preset, label, draft: on ? draft : next, on };
  });
  const custom = !common.some((line) => line.on);
  return [
    ...common,
    {
      key: "CUSTOM",
      label: REPEAT_MENU_WORDS.custom,
      // Custom opens on what the form holds, or on a weekly repeat when it
      // doesn't repeat yet, so the panel has something to change.
      draft:
        draft.preset === "NONE" ? pickRepeatPreset(draft, "WEEKLY") : draft,
      on: custom,
    },
  ];
}

/** The Repeats menu's own word. */
export const REPEAT_MENU_WORDS = { custom: "Custom" } as const;

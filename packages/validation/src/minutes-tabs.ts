import { meetingSectionLabel } from "./meeting-copy";
import type {
  MeetingActionItem,
  MeetingContent,
  MeetingSectionKey,
  MeetingStatus,
} from "./meetings";
import {
  minutesActionRows,
  minutesReadSections,
  minutesSectionCount,
  type MinutesActionRow,
} from "./minutes-read";

/**
 * Posted minutes as the new look lays them out: on the meeting's own event
 * page, under four tabs (Paul, 2026-11-30, the R7 boards in
 * `spec/ui/reference/`: "Summary is for the member who wants to know what is
 * theirs and what happened … Notes is the record … Tasks is every task the
 * meeting made … People is who came"). Which part of the minutes sits in
 * which tab is said once, here, for web and the phone (#6452).
 *
 * `minutes-read.ts` stays the one order and the one rule for which sections
 * show; this only says which tab each of them lands in.
 */

export const MINUTES_TABS = ["summary", "notes", "tasks", "people"] as const;
export type MinutesTab = (typeof MINUTES_TABS)[number];

/** The tabs' words, and the headings the new look words its own way. */
export const MINUTES_TAB_COPY = {
  tabs: {
    summary: "Summary",
    notes: "Notes",
    tasks: "Tasks",
    people: "People",
  } satisfies Record<MinutesTab, string>,
  /** The reader's own action items, first on Summary. */
  yours: "Yours from this meeting",
  /** The TL;DR, as the boards name it. */
  inShort: "In short",
  /** The notes by topic: the Notes tab can't also hold a section named Notes. */
  discussion: "Discussion",
  transcript: "Transcript",
  topics: (count: number) => (count === 1 ? "1 topic" : `${count} topics`),
} as const;

/**
 * The tab each section of the minutes sits in. Summary holds the gist (the
 * TL;DR, the summary behind it, the dates coming up); Tasks holds the action
 * items; People holds who came; every other section is the record, on Notes.
 */
const TAB_OF: Record<MeetingSectionKey, MinutesTab> = {
  tldr: "summary",
  summary: "summary",
  dates: "summary",
  decisions: "notes",
  tabled: "notes",
  announcements: "notes",
  discussion_log: "notes",
  officer_reports: "notes",
  old_business: "notes",
  new_business: "notes",
  action_items: "tasks",
  attendees: "people",
};

export function minutesTabOf(key: MeetingSectionKey): MinutesTab {
  return TAB_OF[key];
}

/**
 * A section's heading under the tabs: the boards' own word where they have
 * one, else the template's label.
 */
export function minutesTabSectionLabel(key: MeetingSectionKey): string {
  if (key === "tldr") return MINUTES_TAB_COPY.inShort;
  if (key === "discussion_log") return MINUTES_TAB_COPY.discussion;
  return meetingSectionLabel(key);
}

/**
 * The tabs a meeting's page shows: all four once its minutes are posted,
 * and on a draft its reader may edit (#6452's step 3B7, #7289; R7Draft,
 * R7Phones 8), where the author reviews it before Post minutes. A meeting
 * with no minutes has no tabs at all (R15Meetings). The event page narrows
 * a draft further, to its author's own (`useEventMinutes`): an officer who
 * may edit someone else's draft gets its row, not its tabs.
 */
export function minutesTabs(
  minutes:
    | { status: MeetingStatus; can_edit?: boolean | null }
    | null
    | undefined,
): readonly MinutesTab[] {
  if (minutes?.status === "posted") return MINUTES_TABS;
  return minutes?.status === "draft" && minutes.can_edit ? MINUTES_TABS : [];
}

/**
 * The sections on Summary, in reading order: In short (or the summary, for
 * minutes with no TL;DR), then Coming up. The reader's own action items lead
 * the tab and are no section: {@link minutesYours}.
 */
export function minutesSummarySections(
  template: readonly MeetingSectionKey[],
  content: MeetingContent,
): MeetingSectionKey[] {
  return minutesReadSections(template, content).filter(
    (key) => TAB_OF[key] === "summary",
  );
}

/** The sections Notes lays open on the tab itself. */
const NOTES_OPEN: readonly MeetingSectionKey[] = ["decisions", "tabled"];

/** A long part of the record: one row on Notes that opens its own page. */
export interface MinutesNotesRow {
  key: MeetingSectionKey | "transcript";
  label: string;
  /**
   * What the row counts: an announcement per line, a topic per heading of
   * the notes. Null where there is nothing to count.
   */
  count: number | null;
}

/**
 * The Notes tab: Decisions and Tabled open on the tab, then each long text
 * section as a row (Announcements, Discussion, and a chapter's officer
 * reports, old and new business when they hold words), then the transcript
 * when the meeting has one.
 */
export function minutesNotesLayout(
  template: readonly MeetingSectionKey[],
  content: MeetingContent,
  hasTranscript: boolean,
): { open: MeetingSectionKey[]; rows: MinutesNotesRow[] } {
  const notes = minutesReadSections(template, content).filter(
    (key) => TAB_OF[key] === "notes",
  );
  const rows: MinutesNotesRow[] = notes
    .filter((key) => !NOTES_OPEN.includes(key))
    .map((key) => ({
      key,
      label: minutesTabSectionLabel(key),
      count: minutesSectionCount(content, key),
    }));
  if (hasTranscript) {
    rows.push({
      key: "transcript",
      label: MINUTES_TAB_COPY.transcript,
      count: null,
    });
  }
  return { open: notes.filter((key) => NOTES_OPEN.includes(key)), rows };
}

/**
 * The number beside Tasks: every action item the minutes hold, whether or
 * not it has become a task yet (the boards count 18 for a meeting whose 18
 * items had no name on them).
 */
export function minutesTasksCount(
  content: { action_items: readonly unknown[] },
): number {
  return content.action_items.length;
}

/**
 * "Yours from this meeting": the reader's own action items, in the
 * checklist's order, each with its stored place.
 */
export function minutesYours(
  items: readonly MeetingActionItem[],
  viewerId: string | null,
  marks?: Parameters<typeof minutesActionRows>[2],
): MinutesActionRow[] {
  return minutesActionRows(items, viewerId, marks).filter((row) => row.mine);
}

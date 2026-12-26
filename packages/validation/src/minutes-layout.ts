import { meetingSectionLabel } from "./meeting-copy";
import type {
  MeetingActionItem,
  MeetingContent,
  MeetingSectionKey,
} from "./meetings";
import {
  minutesActionRows,
  minutesReadSections,
  minutesSectionCount,
  type MinutesActionRow,
} from "./minutes-read";

/**
 * How minutes read on their meeting's page, the same on web and the phone
 * (Paul, 2026-12-26: "Yes, all of it"): In short, what is the reader's, what
 * is coming up and what was decided stand on the page itself, and every
 * other part of the record is a row that opens on a page of its own.
 *
 * `minutes-read.ts` stays the one order and the one rule for which sections
 * hold anything; this only says where each of them stands.
 */

/** What each part is headed with, read or written. */
export const MINUTES_HEADINGS = {
  inShort: "In short",
  /** The reader's own action items. */
  yours: "Yours",
  comingUp: "Coming up",
  decided: "Decided",
  tabled: "Tabled",
  tasks: "Tasks",
  announcements: "Announcements",
  discussion: "Discussion",
  transcript: "Transcript",
} as const;

/** A part's heading: the page's own word where it has one, else the template's. */
function minutesHeading(key: MeetingSectionKey): string {
  if (key === "tldr") return MINUTES_HEADINGS.inShort;
  if (key === "discussion_log") return MINUTES_HEADINGS.discussion;
  return meetingSectionLabel(key);
}

/** What stands on the page itself, so never a row under it. */
const ON_THE_PAGE: readonly MeetingSectionKey[] = [
  "tldr",
  "summary",
  "dates",
  "decisions",
  "tabled",
  "action_items",
  "attendees",
];

/** A long part of the record: a row that opens a page of its own. */
export interface MinutesLayoutRow {
  key: MeetingSectionKey | "transcript";
  label: string;
  /**
   * What the row counts: an announcement per line, a topic per heading of
   * the discussion. Null where there is nothing to count.
   */
  count: number | null;
}

export interface MinutesLayout {
  /** The section In short is read from: the TL;DR, else the summary. */
  gist: { key: "tldr" | "summary"; heading: string } | null;
  /** The chapter's template keeps these, and they hold something. */
  decided: boolean;
  tabled: boolean;
  /**
   * Announcements, Discussion and a chapter's officer reports, old and new
   * business while they hold words, then the transcript when there is one.
   */
  rows: MinutesLayoutRow[];
}

export function minutesLayout(
  template: readonly MeetingSectionKey[],
  content: MeetingContent,
  hasTranscript: boolean,
): MinutesLayout {
  const read = minutesReadSections(template, content);
  const gist = read.find((key) => key === "tldr" || key === "summary");
  const rows = read
    .filter((key) => !ON_THE_PAGE.includes(key))
    .map((key): MinutesLayoutRow => ({
      key,
      label: minutesHeading(key),
      count: minutesSectionCount(content, key),
    }));
  if (hasTranscript) {
    rows.push({
      key: "transcript",
      label: MINUTES_HEADINGS.transcript,
      count: null,
    });
  }
  return {
    gist: gist ? { key: gist, heading: minutesHeading(gist) } : null,
    decided: read.includes("decisions"),
    tabled: read.includes("tabled"),
    rows,
  };
}

/**
 * The number beside Tasks: every action item the minutes hold, whether or
 * not it has become a task yet.
 */
export function minutesTasksCount(content: {
  action_items: readonly unknown[];
}): number {
  return content.action_items.length;
}

/**
 * The reader's own action items, in the checklist's order, each with its
 * stored place.
 */
export function minutesYours(
  items: readonly MeetingActionItem[],
  viewerId: string | null,
  marks?: Parameters<typeof minutesActionRows>[2],
): MinutesActionRow[] {
  return minutesActionRows(items, viewerId, marks).filter((row) => row.mine);
}

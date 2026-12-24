"use client";

import { useMemo, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import { formatClockShort } from "@repo/formatting";
import {
  MINUTES_NOT_YET_COPY,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  isNumberedSpeaker,
  meetingDayLabel,
  meetingDueLabel,
  meetingLocalDay,
  meetingTabledFromLabel,
  minutesNotesLayout,
  minutesPartOf,
  minutesSummarySections,
  minutesTabSectionLabel,
  minutesTabs,
  minutesTasksCount,
  minutesTopics,
  minutesActionMeta,
  minutesActionOwner,
  minutesActionMakeable,
  minutesActionRows,
  minutesVoteOutcome,
  minutesYours,
  isMeetingContentEmpty,
  normalizeMeetingSections,
  parseMinutesNotes,
  readMeetingContent,
  transcriptTurns,
  transcriptVoiceCount,
  type MeetingActionItem,
  type MeetingContent,
  type MinutesNoteLine,
  type MinutesPart,
  type MinutesTab,
  type MinutesTopic,
  type TranscriptTurn,
  memberLabel,
  minutesDraftTasksOf,
  TASK_AUDIENCE_COPY,
  type MinutesDraftTasks,
  SUGGESTION_KIND_COPY,
} from "@repo/validation";
import { useChatOnly, useMeetingsOn } from "./chapter-gates";
import { useCurrentChapter } from "./use-chapters";
import type { EventPage } from "./event-page";
import { useComingUpTracking } from "./coming-up-tracking";
import { onFirstTry } from "./first-try";
import {
  minutesSaveLine,
  useMinutesEditorOver,
  type MinutesEditor,
} from "./minutes-editor";
import { rollCallComparator, type RollCallPerson } from "./fraternal-order";
import { useMemberDisplayNames, useMembers } from "./use-members";
import { usePledgeClasses } from "./use-pledge-classes";
import {
  useCanManageTasks,
  useMeeting,
  useMeetingActionItemTasks,
  useMeetingDraft,
  useMeetings,
  type MeetingActionItemTask,
  type MeetingMinutes,
} from "./use-meetings";
import { useNow } from "./use-now";
import { useViewerUserId } from "./use-user";

/**
 * A meeting's posted minutes on its own event page (cutover 3B2 and 3B4,
 * #7280 and #7287; boards R7Meeting, R7Notes, R7Phones, R15Meetings): the
 * tabs, what Summary and Notes hold, and the parts of the record that open
 * on a page of their own. Web (`apps/web/frapp/events/event-minutes.tsx`)
 * and the phone (`apps/mobile/frapp/events/event-minutes.tsx`) both draw
 * what this answers, in its order and its words, so they can't drift.
 *
 * Posted minutes are answered here, and so is the reader's own draft once
 * it has words in it (3B7, #7289; R7Draft, R7Phones 8): its author reviews
 * it under the same tabs, sets a name and a date on each action item, and
 * posts it from the page. A meeting with no minutes, or a draft still being
 * drafted, empty, or someone else's, is `none`: it keeps the event page's
 * body with no tabs (R15), and what it says about minutes not posted yet is
 * 3B5's (#7281).
 */

/** One of the reader's own action items, first on Summary. */
export interface MinutesYoursRow {
  index: number;
  title: string;
  /** "Due Thursday, December 3", "Overdue", or nothing. */
  meta: string | null;
  status: "done" | "todo" | "overdue";
  /** The task it became, when the reader may open it. */
  taskId: string | null;
}

/** A date the meeting named, on Summary's Coming up. */
export interface MinutesComingUpRow {
  date: string;
  /** "Friday, December 4". */
  day: string;
  text: string;
  /** The event already on the calendar that day for it, which the row opens. */
  eventId: string | null;
}

/** A decision on Notes: its headline, the vote under it, the full text opened. */
export interface MinutesDecisionRow {
  title: string;
  /** "Passed 31 to 5"; empty with no count. */
  vote: string;
  /** The full text, when the headline is not all of it. */
  text: string | null;
}

/** A Notes row that opens a part of the record. */
export interface MinutesPartRow {
  part: MinutesPart;
  label: string;
  /** "12", "20 topics", "58 minutes", or nothing. */
  count: string | null;
}

/**
 * One action item on the Tasks tab (3B3, #7286; R3EventPast): where its task
 * stands as its symbol, who has it and when on one line, and the faces of
 * the people it went to.
 */
export interface MinutesTaskRow {
  index: number;
  title: string;
  /** "Jake · Due Thursday, December 3", "Everyone · 1 of 4 done", "Not a task". */
  meta: string;
  /** Where its task stands; `null` for an item that never became a task. */
  status: "done" | "todo" | "overdue" | null;
  /** The members it went to, for the faces at the row's end. */
  faces: string[];
  /** The reader's own: what Mine keeps. */
  mine: boolean;
  /**
   * The task it became, when the reader may open it: a reader with
   * `tasks:manage`, or the member it went to (#6062).
   */
  taskId: string | null;
  /**
   * The event the item became (#8159: its suggestion's Create event or Same
   * event), for its chip, which opens it. Null for every other item.
   */
  event?: { id: string; name: string } | null;
  /** The item as the minutes hold it: what Assign and Make a task send. */
  item: MeetingActionItem;
  /**
   * Assign and Make a task are offered on it (#6062): an item never made a
   * task, for a reader who may give tasks, and not a second item that reads
   * the same as an earlier one or one with no words, which the server keys
   * as another item or refuses (`minutesActionMakeable`).
   */
  makeable: boolean;
}

/** The Tasks tab's sections, in their order. */
export interface MinutesTasks {
  /** Tasks not done yet, the overdue ones first. */
  open: MinutesTaskRow[];
  overdue: number;
  done: MinutesTaskRow[];
  /** Items the minutes hold that never became a task. */
  notTasks: MinutesTaskRow[];
  /** How many rows are the reader's own, for the Filter's Mine. */
  mine: number;
  /** Every action item, whatever its task (`minutesTasksCount`). */
  total: number;
}

export type MinutesTasksFilter = "all" | "mine";

export interface PostedMinutes {
  meeting: MeetingMinutes;
  tabs: readonly MinutesTab[];
  /** "Minutes posted by Elias Brandt at 10:05 PM", the head's quiet line. */
  postedLine: string;
  /** Edit minutes in the page's ⋯ (R15: never a button once posted). */
  canEdit: boolean;
  summary: {
    yours: MinutesYoursRow[];
    /** In short (or the summary, with no TL;DR): its heading and its lines. */
    inShort: { heading: string; lines: string[] } | null;
    comingUp: MinutesComingUpRow[];
  };
  notes: {
    decisions: MinutesDecisionRow[];
    tabled: { text: string; from: string }[];
    parts: MinutesPartRow[];
  };
  /**
   * Every action item and where its task stands (3B3). `loading` until the
   * marks are read: before then any item may already be a task, so none is
   * called "Not a task" (`minutesActionMakeable`'s rule).
   */
  tasks:
    | { status: "loading" }
    | { status: "error"; error: unknown; retrying: boolean; retry: () => void }
    | ({ status: "ready" } & MinutesTasks);
}

/**
 * The reader's own draft under the tabs (3B7, #7289; R7Draft, R7Phones 8):
 * Summary and Notes as they will read once posted, and Tasks as the action
 * items stand, each with its name and its date to set before Post minutes.
 * Every change goes through `editor`, the one-page editor's own save
 * (`useMinutesEditorOver`), so the tabs and Edit never write two versions.
 */
export interface DraftMinutes {
  /** The draft as stored. What the tabs show is `editor.draft`. */
  meeting: MeetingMinutes;
  tabs: readonly MinutesTab[];
  editor: MinutesEditor;
  /** "Saved at 9:41 PM", "Saving…", "Not saved", or nothing yet. */
  savedLine: string | null;
  summary: {
    /** A draft makes no tasks yet, so nothing is the reader's. */
    yours: MinutesYoursRow[];
    inShort: { heading: string; lines: string[] } | null;
    /** Read only: a draft adds nothing to the calendar before it posts. */
    comingUp: MinutesComingUpRow[];
  };
  notes: PostedMinutes["notes"];
  tasks: MinutesDraftTasks;
}

export type EventMinutes =
  /** `coming` on the first try only (`onFirstTry`). */
  | { status: "loading"; coming: boolean }
  | { status: "none" }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  | ({ status: "posted" } & PostedMinutes)
  | ({ status: "draft" } & DraftMinutes);

/** Minutes the event page draws under the tabs: posted, or the reader's draft. */
export type TabbedMinutes = PostedMinutes | DraftMinutes;

/** A text section's lines as one list: a head kept before its words. */
function sectionLines(text: string): string[] {
  return parseMinutesNotes(text, { outline: false }).map((line) =>
    line.kind === "line" && line.head
      ? `${line.head}: ${line.text}`
      : line.text,
  );
}

/**
 * What a Notes row counts: Announcements a line each, Discussion its topics.
 * Notes with no topic headings count none, never "1 topic". The transcript
 * has no length to show: the recording that knew it is deleted when the
 * minutes post, and `MeetingDto` has no duration (#6449).
 */
function partCount(
  key: MinutesPart,
  count: number | null,
  content: MeetingContent,
): string | null {
  if (key === "discussion_log") {
    const topics = minutesTopics(content.discussion_log).filter(
      (topic) => topic.title,
    ).length;
    return topics > 0 ? MINUTES_TAB_COPY.topics(topics) : null;
  }
  return key === "transcript" || count === null ? null : String(count);
}

/** "at 10:05 PM" on the meeting's own day; "on Monday, November 30" after it. */
function postedWhen(postedAt: string, eventStart: string, now: Date): string {
  return meetingLocalDay(postedAt) === meetingLocalDay(eventStart)
    ? MINUTES_PAGE_COPY.postedAt(formatClockShort(postedAt))
    : MINUTES_PAGE_COPY.postedOn(meetingDayLabel(postedAt, now));
}

/**
 * What Summary's In short and Notes hold, from the minutes' content: shared
 * by posted minutes and a draft, so the two read alike.
 */
function minutesReadOf(
  meeting: Pick<MeetingMinutes, "sections" | "transcript">,
  content: MeetingContent,
  now: Date,
): {
  inShort: { heading: string; lines: string[] } | null;
  notes: PostedMinutes["notes"];
} {
  const template = normalizeMeetingSections(meeting.sections);
  const summaryKey = minutesSummarySections(template, content).find(
    (key) => key === "tldr" || key === "summary",
  );
  const inShort = summaryKey
    ? {
        heading: minutesTabSectionLabel(summaryKey),
        lines: sectionLines(content[summaryKey]),
      }
    : null;
  const layout = minutesNotesLayout(
    template,
    content,
    !!meeting.transcript?.trim(),
  );
  const parts = layout.rows.flatMap((row): MinutesPartRow[] => {
    const part = minutesPartOf(row.key);
    return part
      ? [{ part, label: row.label, count: partCount(part, row.count, content) }]
      : [];
  });
  return {
    inShort,
    notes: {
      decisions: layout.open.includes("decisions")
        ? content.decisions.map((decision) => {
            const headline = decision.headline?.trim() || null;
            return {
              title: headline ?? decision.text,
              vote: minutesVoteOutcome(decision.vote),
              text:
                headline && headline !== decision.text ? decision.text : null,
            };
          })
        : [],
      tabled: layout.open.includes("tabled")
        ? content.tabled.map((item) => ({
            text: item.text,
            from: meetingTabledFromLabel(item, now),
          }))
        : [],
      parts,
    },
  };
}

/**
 * The Tasks tab from the minutes' action items and their marks: Open (the
 * overdue first), Done, then the items that never became tasks. Each row is
 * worded the way the minutes' checklist words it (`minutesActionOwner`,
 * `minutesActionMeta`), so the two never say a task's who differently.
 */
export function minutesTasksOf(parts: {
  items: readonly MeetingActionItem[];
  /** Read: an item with none never became a task. */
  marks: ReadonlyMap<number, MeetingActionItemTask>;
  viewerId: string | null;
  nameOf: (userId: string) => string;
  now: Date;
  /**
   * Whether the reader may make them tasks (`useCanManageTasks`, the
   * action-item route's own check): each row's `makeable` (#6062).
   */
  canMake?: boolean;
}): MinutesTasks {
  const { items, marks, viewerId, nameOf, now, canMake = false } = parts;
  const makeable = canMake
    ? minutesActionMakeable(items, marks)
    : new Set<number>();
  const rows = minutesActionRows(items, viewerId, marks).map(
    (row): MinutesTaskRow => {
      const mark = marks?.get(row.index) ?? null;
      const item = row.item;
      const dueLabel = item.due_date
        ? meetingDueLabel(item.due_date, now)
        : null;
      if (!mark) {
        // Not a task (yet): whoever the minutes named, as the item names
        // them (one member, several, or everyone invited), and its day.
        const named = item.assignee_ids ?? [];
        const owner = item.audience
          ? TASK_AUDIENCE_COPY.everyone
          : named.length > 0
            ? TASK_AUDIENCE_COPY.peopleNames(named.map(nameOf))
            : minutesActionOwner({
                ownerId: item.owner_user_id,
                task: null,
                group: null,
                nameOf,
              });
        return {
          index: row.index,
          title: item.text,
          meta: [
            minutesActionMeta({ owner, dueLabel, group: null, done: false }),
            MINUTES_PAGE_COPY.tasks.notATask,
          ].join(" · "),
          status: null,
          faces:
            named.length > 0
              ? [...named]
              : item.owner_user_id
                ? [item.owner_user_id]
                : [],
          mine: row.mine,
          taskId: null,
          event: null,
          item,
          makeable: makeable.has(row.index),
        };
      }
      if (mark.event) {
        // It became an event (#8159): done, given to nobody, its day said.
        return {
          index: row.index,
          title: item.text,
          meta: [
            SUGGESTION_KIND_COPY.event,
            // A dated event's own day; a timed one's in the reader's zone.
            mark.event.start_date
              ? meetingDueLabel(mark.event.start_date, now)
              : meetingDayLabel(mark.event.start_time, now),
          ]
            .filter(Boolean)
            .join(" · "),
          status: mark.status,
          faces: [],
          mine: row.mine,
          taskId: null,
          event: { id: mark.event.id, name: mark.event.name },
          item,
          makeable: false,
        };
      }
      const owner = minutesActionOwner({
        ownerId: item.owner_user_id,
        task: mark,
        group: mark.group,
        nameOf,
      });
      return {
        index: row.index,
        title: item.text,
        meta: minutesActionMeta({
          owner,
          dueLabel,
          group: mark.group,
          done: mark.done,
          overdue: mark.status === "overdue",
        }),
        status: mark.status,
        faces: [...mark.who.assignee_ids],
        mine: row.mine,
        taskId: mark.task?.id ?? null,
        event: null,
        item,
        makeable: false,
      };
    },
  );
  const open = rows.filter(
    (row) => row.status === "todo" || row.status === "overdue",
  );
  // Overdue first; otherwise the checklist's order (yours, then by due day).
  open.sort(
    (a, b) => Number(b.status === "overdue") - Number(a.status === "overdue"),
  );
  return {
    open,
    overdue: open.filter((row) => row.status === "overdue").length,
    done: rows.filter((row) => row.status === "done"),
    notTasks: rows.filter((row) => row.status === null),
    mine: rows.filter((row) => row.mine).length,
    total: minutesTasksCount({ action_items: items }),
  };
}

/** The Tasks tab under its Filter: everyone's, or only the reader's own. */
export function filterMinutesTasks(
  tasks: MinutesTasks,
  filter: MinutesTasksFilter,
): MinutesTasks {
  if (filter === "all") return tasks;
  const open = tasks.open.filter((row) => row.mine);
  return {
    open,
    overdue: open.filter((row) => row.status === "overdue").length,
    done: tasks.done.filter((row) => row.mine),
    notTasks: tasks.notTasks.filter((row) => row.mine),
    mine: tasks.mine,
    total: tasks.total,
  };
}

/** One member on the People tab, marked as attendance marked them. */
export interface MinutesPerson {
  userId: string;
  name: string;
  avatarUrl: string | null;
  status: "here" | "late" | "excused" | "absent";
}

/** The People tab (3B3, #7286; R7Phones 4). */
export interface MinutesPeople {
  status: "ready";
  /** Excused. */
  missed: MinutesPerson[];
  /** Here and Late. */
  came: MinutesPerson[];
}

/**
 * Who came to the meeting: the minutes' own check-ins (`MeetingDto.attendees`, the
 * event's check-ins as the server reads them), which name who came and who
 * was excused but not who stayed away. `null` when there is no People tab:
 * a chapter whose minutes template leaves Attendees out gets `attendees:
 * null`, having chosen not to show readers who came, and the page keeps its
 * own Who's coming. Whoever takes attendance marks it in People instead
 * (`AttendanceMarking` on both apps; Paul, 2026-12-14), so their tab never
 * draws this.
 */
export function minutesPeopleOf(parts: {
  attendees: MeetingMinutes["attendees"];
  nameOf: (userId: string) => string;
  avatarOf: (userId: string) => string | null;
  /**
   * The roll call's order (`rollCallComparator`, #6529) for the readers'
   * lists; by name when left out.
   */
  order?: (a: RollCallPerson, b: RollCallPerson) => number;
}): MinutesPeople | null {
  const { attendees, nameOf, avatarOf } = parts;
  if (!attendees) return null;
  const person = (
    userId: string,
    status: MinutesPerson["status"],
  ): MinutesPerson => ({
    userId,
    name: nameOf(userId),
    avatarUrl: avatarOf(userId),
    status,
  });
  const asPerson = (entry: MinutesPerson): RollCallPerson => ({
    user_id: entry.userId,
    display_name: entry.name,
  });
  const order = parts.order
    ? (a: MinutesPerson, b: MinutesPerson) =>
        parts.order!(asPerson(a), asPerson(b))
    : (a: MinutesPerson, b: MinutesPerson) => a.name.localeCompare(b.name);
  return {
    status: "ready",
    missed: attendees.excused.map((id) => person(id, "excused")).sort(order),
    came: [
      ...attendees.present.map((id) => person(id, "here")),
      ...attendees.late.map((id) => person(id, "late")),
    ].sort(order),
  };
}

/**
 * The People tab for an event page and its posted minutes; `null` with no
 * posted minutes, before the page is read, or when the chapter shows readers
 * no attendance (the tab is left out and the page keeps its own People).
 */
export function useMinutesPeople(
  page: EventPage,
  meeting: MeetingMinutes | null,
): MinutesPeople | null {
  const { nameFor, avatarFor } = useMemberDisplayNames();
  const membersRead = useMembers({ enabled: !!meeting });
  const classesRead = usePledgeClasses({ enabled: !!meeting });
  // The page is a new answer each render, so there is nothing to keep.
  // Whoever takes attendance marks it in People, so reads none of this.
  if (page.status !== "ready" || !meeting || page.attendanceAction) {
    return null;
  }
  return minutesPeopleOf({
    attendees: meeting.attendees,
    nameOf: (userId) => memberLabel(nameFor(userId), userId),
    avatarOf: (userId) => avatarFor(userId) ?? null,
    order: rollCallComparator(
      membersRead.data ?? null,
      classesRead.data ?? null,
    ),
  });
}

const NO_DATES: MeetingContent["dates"] = [];

/**
 * Posted minutes as the tabs read them: Summary's yours, In short and
 * Coming up, the Notes rows and Tasks. One reading for the event page
 * (`useEventMinutes`) and for minutes with no event (`useMeetingMinutes`,
 * #7809), so the two never drift.
 */
function usePostedMinutesAnswer(
  posted: MeetingMinutes | null,
  {
    withSummary,
    nowMs,
    viewerId,
    nameFor,
  }: {
    withSummary: boolean;
    nowMs: number;
    viewerId: ReturnType<typeof useViewerUserId>;
    nameFor: ReturnType<typeof useMemberDisplayNames>["nameFor"];
  },
): PostedMinutes | null {
  const marks = useMeetingActionItemTasks(posted?.id ?? null, {
    enabled: withSummary && !!posted && posted.content.action_items.length > 0,
  });
  const {
    isError: marksFailed,
    error: marksError,
    isFetching: marksFetching,
    refetch: refetchMarks,
  } = marks;
  const dates = withSummary && posted ? posted.content.dates : NO_DATES;
  const canMake = useCanManageTasks();
  const { tracking } = useComingUpTracking(dates);

  const answer = useMemo((): PostedMinutes | null => {
    if (!posted) return null;
    const now = new Date(nowMs);
    const content = posted.content;
    const byIndex = new Map(
      (marks.data ?? []).map((mark) => [mark.index, mark]),
    );
    const yours = minutesYours(content.action_items, viewerId, byIndex).map(
      (row): MinutesYoursRow => {
        const mark = byIndex.get(row.index);
        const status = mark?.status ?? "todo";
        const due = meetingDueLabel(row.item.due_date, now);
        return {
          index: row.index,
          title: row.item.text,
          meta:
            status === "overdue"
              ? MINUTES_PAGE_COPY.overdue
              : due
                ? MINUTES_PAGE_COPY.due(due)
                : null,
          status,
          taskId: mark?.task?.id ?? null,
        };
      },
    );
    const { inShort, notes } = minutesReadOf(posted, content, now);
    const comingUp = content.dates.map((date, index): MinutesComingUpRow => ({
      date: date.date,
      day: meetingDueLabel(date.date, now),
      text: date.text,
      eventId: tracking[index]?.event?.id ?? null,
    }));
    const postedBy = posted.posted_by ? nameFor(posted.posted_by) : null;
    return {
      meeting: posted,
      tabs: minutesTabs(posted),
      postedLine: posted.posted_at
        ? MINUTES_PAGE_COPY.postedBy(
            postedBy,
            postedWhen(posted.posted_at, posted.event_start_time, now),
          )
        : posted.status === "draft"
          ? MINUTES_NOT_YET_COPY.draftRow
          : MINUTES_PAGE_COPY.postedBy(postedBy, "").trim(),
      canEdit: !!posted.can_edit,
      summary: { yours, inShort, comingUp },
      notes,
      tasks:
        marks.data || content.action_items.length === 0
          ? {
              status: "ready",
              ...minutesTasksOf({
                items: content.action_items,
                marks: byIndex,
                viewerId,
                nameOf: (userId) => memberLabel(nameFor(userId), userId),
                now,
                canMake,
              }),
            }
          : marksFailed
            ? {
                status: "error",
                error: marksError,
                retrying: marksFetching,
                retry: () => void refetchMarks(),
              }
            : { status: "loading" },
    };
  }, [
    posted,
    marks.data,
    marksFailed,
    marksError,
    marksFetching,
    refetchMarks,
    viewerId,
    tracking,
    nameFor,
    nowMs,
    canMake,
  ]);
  return answer;
}

/**
 * A chat only chapter changes no minutes (#8877), so a draft with words in it
 * reads as posted minutes do, under "Draft", rather than in the editor.
 */
function readsDraft(
  meeting: MeetingMinutes | undefined,
  chatOnly: boolean,
): boolean {
  return (
    chatOnly &&
    meeting?.status === "draft" &&
    !isMeetingContentEmpty(readMeetingContent(meeting.content))
  );
}

/**
 * The event's posted minutes, or the reader's own draft, read from its
 * Minutes list (`GET /v1/meetings?event_id=`) and then the minutes
 * themselves. `none` until the list says there are any, so an event with no
 * minutes never flashes a skeleton for them.
 */
export function useEventMinutes(
  eventId: string,
  options?: {
    /**
     * Read what only the tabs draw: the action items' tasks (Summary's
     * yours, and Tasks) and the events on the calendar for Coming up. A
     * part's own page leaves it off.
     */
    summary?: boolean;
    /**
     * Start from the whole Minutes list's rows for the event while its own
     * are read (`useMeetings`): the event's page. Off where a row missing
     * from that list would be said to be gone.
     */
    fromList?: boolean;
  },
): EventMinutes {
  const withSummary = options?.summary ?? true;
  const nowMs = useNow();
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  // Nothing at all while the chapter has meetings switched off
  // (`useMeetingsOn`): the API still answers reads then.
  const on = useMeetingsOn();
  const list = useMeetings({
    eventId,
    enabled: on,
    fromList: options?.fromList,
  });
  const rows = on ? (list.data ?? []) : [];
  const postedRow = rows.find((row) => row.status === "posted");
  // The reader's own draft (3B7): someone else's is theirs until it posts.
  const draftRow = postedRow
    ? undefined
    : rows.find(
        (row) =>
          row.status === "draft" && !!viewerId && row.created_by === viewerId,
      );
  const read = useMeeting(postedRow?.id ?? draftRow?.id ?? null);
  const meeting = read.data;
  const chatOnly = useChatOnly();
  const posted =
    meeting?.status === "posted" || readsDraft(meeting, chatOnly)
      ? (meeting ?? null)
      : null;
  // A draft being written by Frapp keeps its drafting steps (3B5) until it
  // is ready; an empty one keeps its start card.
  const drafting = useMeetingDraft(draftRow?.id ?? null, {
    enabled: !!draftRow,
  });
  // Known first: until the draft's state is read, it may be one Frapp is
  // drafting again over words already there. A failed read shows the tabs.
  const draftingKnown = drafting.isSuccess || drafting.isError;
  const draftMeeting =
    meeting?.status === "draft" &&
    meeting.can_edit &&
    draftingKnown &&
    drafting.data?.status !== "drafting" &&
    !isMeetingContentEmpty(readMeetingContent(meeting.content))
      ? meeting
      : null;
  // A part's own page holds one too, untouched, so it reads a draft's part
  // as the tabs do.
  const editor = useMinutesEditorOver(draftMeeting, () => read.refetch());
  const answer = usePostedMinutesAnswer(posted, {
    withSummary,
    nowMs,
    viewerId,
    nameFor,
  });

  // The draft as it stands on screen: what the tabs change shows at once.
  const draftContent = editor?.draft.content ?? draftMeeting?.content ?? null;
  const draftAnswer = useMemo(() => {
    if (!draftMeeting || !draftContent) return null;
    const now = new Date(nowMs);
    const { inShort, notes } = minutesReadOf(draftMeeting, draftContent, now);
    return {
      meeting: draftMeeting,
      tabs: minutesTabs(draftMeeting),
      summary: {
        yours: [],
        inShort,
        comingUp: draftContent.dates
          .filter((date) => date.date && date.text.trim())
          .map((date): MinutesComingUpRow => ({
            date: date.date,
            day: meetingDueLabel(date.date, now),
            text: date.text,
            eventId: null,
          })),
      },
      notes,
      tasks: minutesDraftTasksOf(
        draftContent.action_items,
        (userId) => memberLabel(nameFor(userId), userId),
        // The viewer is who posts: To tell lists what their Post sends.
        viewerId,
        now,
      ),
    };
  }, [draftMeeting, draftContent, nameFor, nowMs, viewerId]);

  // Off, or the chapter not read yet: the page goes on with no minutes.
  if (!on) return { status: "none" };
  if (list.isError && !list.data) {
    return {
      status: "error",
      error: list.error,
      retrying: list.isFetching,
      retry: () => void list.refetch(),
    };
  }
  if (!list.data) return { status: "loading", coming: onFirstTry(list) };
  // Posted from this page: the minutes read posted before the list does.
  if (answer) return { status: "posted", ...answer };
  if (draftAnswer && editor) {
    return {
      status: "draft",
      ...draftAnswer,
      editor,
      savedLine: minutesSaveLine(editor),
    };
  }
  if (!postedRow) return { status: "none" };
  // The list says posted, but the minutes are gone for this viewer (deleted,
  // or moved to a draft since): the page goes on without them.
  if (statusOf(read.error) === 404 || (meeting && !posted)) {
    return { status: "none" };
  }
  if (read.isError) {
    return {
      status: "error",
      error: read.error,
      retrying: read.isFetching,
      retry: () => void read.refetch(),
    };
  }
  return { status: "loading", coming: onFirstTry(read) };
}

/**
 * Whether an event that is over still waits to hear about its minutes, so
 * its page holds the places they may take: the line naming who posted them,
 * and the tabs, which posted minutes change. Only on the first try, and only
 * until the tabs have been drawn: minutes posted while someone marks
 * attendance never take the tabs from under them.
 */
export function useEventMinutesComing(
  eventId: string,
  phase: "upcoming" | "live" | "past",
  minutes: EventMinutes,
): boolean {
  const coming =
    phase === "past" && minutes.status === "loading" && minutes.coming;
  const [drawnFor, setDrawnFor] = useState<string | null>(null);
  if (!coming && drawnFor !== eventId) setDrawnFor(eventId);
  return coming && drawnFor !== eventId;
}

/**
 * Minutes read by their own id, for posted minutes with no event (#7809):
 * the same reading as the event page's tabs (`usePostedMinutesAnswer`),
 * under a head of the minutes' own title and day. Minutes that have an
 * event, or are a draft, answer `elsewhere` with what was read, and the
 * page sends them on where `minutesOpening` says. Minutes that are gone, or
 * not this reader's, answer `none`.
 */
export type MeetingMinutesView =
  | { status: "loading" }
  | { status: "none" }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  | { status: "elsewhere"; meeting: MeetingMinutes }
  | ({ status: "posted"; title: string } & PostedMinutes);

export function useMeetingMinutes(
  meetingId: string,
  options?: { summary?: boolean },
): MeetingMinutesView {
  const withSummary = options?.summary ?? true;
  const nowMs = useNow();
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const on = useMeetingsOn();
  // The chapter not read yet is not meetings off: this page waits for it
  // rather than saying the minutes are gone.
  const chapter = useCurrentChapter();
  const chapterRead = chapter.data !== undefined;
  const read = useMeeting(on ? meetingId : null);
  const meeting = read.data;
  const chatOnly = useChatOnly();
  const posted =
    meeting &&
    !meeting.event_id &&
    (meeting.status === "posted" || readsDraft(meeting, chatOnly))
      ? meeting
      : null;
  const answer = usePostedMinutesAnswer(posted, {
    withSummary,
    nowMs,
    viewerId,
    nameFor,
  });
  if (!chapterRead) {
    return chapter.isError
      ? {
          status: "error",
          error: chapter.error,
          retrying: chapter.isFetching,
          retry: () => void chapter.refetch(),
        }
      : { status: "loading" };
  }
  if (!on) return { status: "none" };
  if (answer && posted) {
    return {
      status: "posted",
      title: minutesPageTitle(
        posted.event_name,
        posted.event_start_time,
        nowMs,
      ),
      ...answer,
    };
  }
  if (meeting) return { status: "elsewhere", meeting };
  if (statusOf(read.error) === 404) return { status: "none" };
  if (read.isError) {
    return {
      status: "error",
      error: read.error,
      retrying: read.isFetching,
      retry: () => void read.refetch(),
    };
  }
  return { status: "loading" };
}

/** "Retreat planning · Sunday, November 29": the page's head. */
function minutesPageTitle(name: string, startTime: string, nowMs: number) {
  const day = meetingDayLabel(startTime, new Date(nowMs));
  return [name, day].filter(Boolean).join(" · ");
}

/** A member a transcript names, drawn with their face. */
export interface TranscriptSpeaker {
  userId: string;
  avatarUrl: string | null;
}

/** What a part's own page draws (3B4). */
export type MinutesPartPage =
  | { status: "loading" }
  | { status: "gone" }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  | {
      status: "ready";
      title: string;
      /** "Chapter · Sunday, November 29", and the voices on the transcript. */
      subtitle: string;
      /** The event's name: where the back arrow goes. */
      eventName: string;
      body:
        | { kind: "lines"; lines: MinutesNoteLine[] }
        | { kind: "topics"; topics: MinutesTopic[] }
        | {
            kind: "transcript";
            turns: TranscriptTurn[];
            /** The member each named voice is, by their name on the roster. */
            speakers: ReadonlyMap<string, TranscriptSpeaker>;
          };
    };

/**
 * One part of an event's posted minutes, on its own page: Announcements,
 * Discussion by topic, a chapter's officer reports or business, or the
 * transcript (R15Meetings, "The transcript"). `gone` when these minutes
 * hold no such part.
 */
export function useMinutesPart(
  eventId: string,
  part: MinutesPart,
): MinutesPartPage {
  return useMinutesPartOf(useEventMinutes(eventId, { summary: false }), part);
}

/**
 * A part of posted minutes with no event (#7809), on its own page as an
 * event's is: read by the minutes' id, not their event's.
 */
export function useMeetingMinutesPart(
  meetingId: string,
  part: MinutesPart,
): {
  page: MinutesPartPage;
  /**
   * The minutes, once read, when they open elsewhere: they have an event
   * now, or are a draft. The page sends the part on to where they are.
   */
  elsewhere: MeetingMinutes | null;
} {
  const minutes = useMeetingMinutes(meetingId, { summary: false });
  const page = useMinutesPartOf(
    minutes.status === "elsewhere" ? { status: "loading" } : minutes,
    part,
  );
  return {
    page,
    elsewhere: minutes.status === "elsewhere" ? minutes.meeting : null,
  };
}

/** A part's page from the minutes as read, by their event or their id. */
function useMinutesPartOf(
  minutes: EventMinutes | Exclude<MeetingMinutesView, { status: "elsewhere" }>,
  part: MinutesPart,
): MinutesPartPage {
  const { byId, avatarFor } = useMemberDisplayNames();
  const now = new Date(useNow());
  const transcript =
    minutes.status === "posted" || minutes.status === "draft"
      ? (minutes.meeting.transcript ?? "")
      : "";
  const turns = useMemo(() => transcriptTurns(transcript), [transcript]);
  const speakers = useMemo(() => {
    const byName = new Map<string, string>();
    for (const [userId, name] of Object.entries(byId)) {
      if (name) byName.set(name.trim().toLowerCase(), userId);
    }
    const found = new Map<string, TranscriptSpeaker>();
    // Keyed by the speaker as the turn carries it, which the pages look up
    // by; matched to the roster by the name alone.
    for (const turn of turns) {
      const speaker = turn.speaker;
      const name = speaker?.trim();
      if (!speaker || !name || isNumberedSpeaker(name) || found.has(speaker)) {
        continue;
      }
      const userId = byName.get(name.toLowerCase());
      if (userId) found.set(speaker, { userId, avatarUrl: avatarFor(userId) });
    }
    return found;
  }, [turns, byId, avatarFor]);

  if (minutes.status === "loading") return { status: "loading" };
  if (minutes.status === "error") return minutes;
  if (minutes.status === "none") return { status: "gone" };
  // A draft's part reads as it is stored; posted minutes', as posted.
  const row = minutes.notes.parts.find((entry) => entry.part === part);
  if (!row) return { status: "gone" };
  const meeting = minutes.meeting;
  const head = [
    meeting.event_name,
    meetingDayLabel(meeting.event_start_time, now),
  ]
    .filter(Boolean)
    .join(" · ");
  if (part === "transcript") {
    const voices = transcriptVoiceCount(turns);
    return {
      status: "ready",
      title: row.label,
      subtitle: [
        head,
        row.count,
        voices > 0 ? MINUTES_PAGE_COPY.transcript.voices(voices) : null,
      ]
        .filter(Boolean)
        .join(" · "),
      eventName: meeting.event_name,
      body: { kind: "transcript", turns, speakers },
    };
  }
  const text = meeting.content[part];
  return {
    status: "ready",
    title: row.label,
    subtitle: head,
    eventName: meeting.event_name,
    body:
      part === "discussion_log"
        ? { kind: "topics", topics: minutesTopics(text) }
        : { kind: "lines", lines: parseMinutesNotes(text, { outline: false }) },
  };
}

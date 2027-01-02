"use client";

import { useMemo, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import {
  formatDayStub,
  formatEventStubWhen,
  formatStubDay,
} from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import {
  MINUTES_HEADINGS,
  MINUTES_PAGE_COPY,
  isMinutesPart,
  isNumberedSpeaker,
  meetingDayLabel,
  meetingPartLine,
  meetingDueLabel,
  meetingTabledFromLabel,
  minutesLayout,
  minutesTasksCount,
  minutesTopics,
  minutesActionMeta,
  minutesActionOwner,
  minutesActionMakeable,
  minutesActionRows,
  minutesVoteRead,
  minutesYours,
  isMeetingContentEmpty,
  normalizeMeetingSections,
  parseMinutesNotes,
  readMeetingContent,
  transcriptTurns,
  transcriptVoiceCount,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingTabledItem,
  type MinutesNoteLine,
  type MinutesPart,
  type MinutesTextPart,
  type MinutesTopic,
  type TranscriptTurn,
  memberLabel,
  SUGGESTION_KIND_COPY,
} from "@repo/validation";
import { useChatOnly, useMeetingsOn } from "./chapter-gates";
import { useCurrentChapter } from "./use-chapters";
import type { EventPage } from "./event-page";
import { useComingUpTracking, type ComingUpEvent } from "./coming-up-tracking";
import { onFirstTry } from "./first-try";
import { useMinutesEditorOver, type MinutesEditor } from "./minutes-editor";
import { rollCallComparator, type RollCallPerson } from "./fraternal-order";
import { useEventTypeColours, type EventTypeColours } from "./use-event-types";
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
 * A meeting's minutes on its own event page: what stands on the page itself
 * (In short, the reader's own tasks, what is coming up and what was decided)
 * and the rows that open the rest of the record on pages of their own. Web
 * (`apps/web/frapp/events/`) and the phone (`apps/mobile/frapp/events/`)
 * both draw what this answers, in its order and its words, so they can't
 * drift.
 *
 * Posted minutes are answered here, and so is the reader's own draft once it
 * has words in it, which its author writes and posts from the same page
 * (`minutes-writing.ts`). A meeting with no minutes, or a draft still being
 * drafted, empty, or someone else's, is `none`: what the page says about
 * those is `minutes-not-yet.ts`.
 */

/** One of the reader's own action items, as a task's card. */
export interface MinutesYoursRow {
  index: number;
  title: string;
  /** "Due Thursday, December 3", "Overdue", or nothing. */
  line: string | null;
  status: "done" | "todo" | "overdue";
  /** The task it became, when the reader may open it. */
  taskId: string | null;
}

/** A date the meeting named, as a day's ticket. */
export interface MinutesComingUpRow {
  date: string;
  title: string;
  day: { month: string; date: string };
  /** "Saturday at 9:00 AM" for its event, else the weekday. */
  line: string | null;
  color: TicketColour;
  /** The event already on the calendar that day for it, which it opens. */
  eventId: string | null;
}

/** Something the meeting decided, in full. */
interface MinutesDecisionRow {
  title: string;
  /** The full text, when the headline is not all of it. */
  text: string | null;
  /** `decided` where nobody counted, so nothing says which way it went. */
  outcome: "passed" | "failed" | "decided";
  /** "Passed 31 to 5" over its bar; null with no count. */
  vote: { words: string; share: number | null } | null;
}

/** A row under the minutes that opens a part of the record. */
export interface MinutesPartRow {
  part: MinutesPart;
  label: string;
  /** "12", "20 topics", or nothing. */
  count: string | null;
}

/** In short, or the summary for minutes with no TL;DR. */
type MinutesGist = { heading: string; lines: string[] };

/**
 * One action item in Tasks, as a task's card: where its task stands, who
 * has it and when on one line, and the people it went to.
 */
export interface MinutesTaskRow {
  index: number;
  title: string;
  /** "Jake · Due Thursday, December 3", "Everyone · 1 of 4 done", "Not a task". */
  meta: string;
  /** Where its task stands; `null` for an item that never became a task. */
  status: "done" | "todo" | "overdue" | null;
  /** The members it went to, for the face on its card. */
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

/** What Tasks holds, in its order. */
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
  /**
   * "Written by Elias Brandt.", what the minutes end with before who can
   * read them; null when nobody is named.
   */
  writtenBy: string | null;
  /** Edit minutes in the page's ⋯ (never a button once posted). */
  canEdit: boolean;
  inShort: MinutesGist | null;
  yours: MinutesYoursRow[];
  comingUp: MinutesComingUpRow[];
  /** Whether the reader may put one with no event on the calendar. */
  canAdd: boolean;
  decisions: MinutesDecisionRow[];
  tabled: { text: string; from: string }[];
  /** Tasks, then each long part of the record that holds anything. */
  parts: MinutesPartRow[];
  /**
   * Every action item and where its task stands. `loading` until the marks
   * are read: before then any item may already be a task, so none is called
   * "Not a task" (`minutesActionMakeable`'s rule).
   */
  tasks:
    | { status: "loading" }
    | { status: "error"; error: unknown; retrying: boolean; retry: () => void }
    | ({ status: "ready" } & MinutesTasks);
}

/**
 * The reader's own draft, written on the page itself (`minutes-writing.ts`)
 * through `editor`, the one save every writer uses (`useMinutesEditorOver`).
 */
export interface DraftMinutes {
  /** The draft as stored. What the page shows is `editor.draft`. */
  meeting: MeetingMinutes;
  editor: MinutesEditor;
  /** The parts of the record that are read, not written, on the page. */
  parts: MinutesPartRow[];
}

export type EventMinutes =
  /** `coming` on the first try only (`onFirstTry`). */
  | { status: "loading"; coming: boolean }
  /**
   * `reading` while that isn't known yet: the chapter or the viewer is still
   * being read, or a draft of the viewer's is. `fromList` while it is only
   * what the whole list held, which the event's own read may still correct.
   */
  | { status: "none"; reading?: boolean; fromList?: boolean }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  | ({ status: "posted" } & PostedMinutes)
  | ({ status: "draft" } & DraftMinutes);

/**
 * Whether an event is known to have minutes here, or to have none. Until then
 * a link to a part of them waits: answered sooner, it would land on a page
 * that is about to become the minutes'.
 */
export function eventMinutesRead(minutes: EventMinutes): boolean {
  return minutes.status === "none"
    ? !minutes.reading && !minutes.fromList
    : minutes.status !== "loading";
}

/** A text section's lines as one list: a head kept before its words. */
function sectionLines(text: string): string[] {
  return parseMinutesNotes(text, { outline: false }).map((line) =>
    line.kind === "line" && line.head
      ? `${line.head}: ${line.text}`
      : line.text,
  );
}

/**
 * What a row counts: Announcements a line each, Discussion its topics. A
 * discussion with no topic headings counts none, never "1 topic". The transcript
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
    return topics > 0 ? MINUTES_PAGE_COPY.topics(topics) : null;
  }
  return key === "transcript" || count === null ? null : String(count);
}

/** A decision as it reads: its headline over its words, and how it came out. */
function minutesDecisionOf(
  decision: MeetingContent["decisions"][number],
): MinutesDecisionRow {
  const headline = decision.headline?.trim() || null;
  const vote = minutesVoteRead(decision.vote);
  return {
    title: headline ?? decision.text,
    text: headline && headline !== decision.text ? decision.text : null,
    outcome: vote?.outcome ?? "decided",
    vote: vote && { words: vote.words, share: vote.share },
  };
}

/** Something put off, and when it first came up when it has before. */
const minutesTabledOf = (item: MeetingTabledItem, now: Date) => ({
  text: item.text,
  from: meetingTabledFromLabel(item, now),
});

/**
 * The dates a meeting named, as tickets: one with its event on the calendar
 * says the event's own time in its type's color; any other is plain and says
 * its weekday.
 */
export function minutesComingUpOf(
  dates: MeetingContent["dates"],
  {
    events,
    colourOf,
    now,
  }: {
    /** Each date's event, by its place; none for a draft's. */
    events: readonly (ComingUpEvent | null | undefined)[];
    colourOf: EventTypeColours;
    now: Date;
  },
): MinutesComingUpRow[] {
  return dates.flatMap((date, index) => {
    if (!date.date || !date.text.trim()) return [];
    const event = events[index] ?? null;
    return [
      {
        date: date.date,
        title: date.text,
        day: formatDayStub(date.date),
        line: event
          ? formatEventStubWhen(event.when, now)
          : formatStubDay(date.date, now),
        color: event ? colourOf(event.event_type_id) : "plain",
        eventId: event?.id ?? null,
      },
    ];
  });
}

/** What of the record stands on the page, and the rows for the rest. */
function minutesRecordOf(
  meeting: Pick<MeetingMinutes, "sections" | "transcript">,
  content: MeetingContent,
) {
  const layout = minutesLayout(
    normalizeMeetingSections(meeting.sections),
    content,
    !!meeting.transcript?.trim(),
  );
  return {
    ...layout,
    parts: layout.rows.flatMap(({ key, label, count }): MinutesPartRow[] =>
      isMinutesPart(key)
        ? [{ part: key, label, count: partCount(key, count, content) }]
        : [],
    ),
  };
}

/** A draft's Announcements and Discussion are written on the page. */
const WRITTEN: readonly MinutesPart[] = ["announcements", "discussion_log"];

/**
 * Tasks from the minutes' action items and their marks: Open (the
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
        // them, and its day.
        const named = item.assignee_ids ?? [];
        const owner = minutesActionOwner({
          item,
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
        item,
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

/** Tasks under its Filter: everyone's, or only the reader's own. */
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

/** One member in People, marked as attendance marked them. */
export interface MinutesPerson {
  userId: string;
  name: string;
  avatarUrl: string | null;
  status: "here" | "late" | "excused" | "absent";
}

/** Who came, and who was excused. */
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
 * was excused but not who stayed away. `null` for a chapter whose minutes
 * template leaves Attendees out (`attendees: null`), having chosen not to
 * show readers who came: the page keeps its own Who's coming. Whoever takes
 * attendance marks it in People instead (`AttendanceMarking` on both apps;
 * Paul, 2026-12-14), so theirs never draws this.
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
 * Who came, for an event page and its posted minutes; `null` with no posted
 * minutes, before the page is read, or when the chapter shows readers no
 * attendance.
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
 * Posted minutes as their page reads them. One reading for the event page
 * (`useEventMinutes`) and for minutes with no event (`useMeetingMinutes`,
 * #7809), so the two never drift.
 */
function usePostedMinutesAnswer(
  posted: MeetingMinutes | null,
  {
    withPage,
    nowMs,
    viewerId,
    nameFor,
  }: {
    withPage: boolean;
    nowMs: number;
    viewerId: ReturnType<typeof useViewerUserId>;
    nameFor: ReturnType<typeof useMemberDisplayNames>["nameFor"];
  },
): PostedMinutes | null {
  const marks = useMeetingActionItemTasks(posted?.id ?? null, {
    enabled: withPage && !!posted && posted.content.action_items.length > 0,
  });
  const {
    isError: marksFailed,
    error: marksError,
    isFetching: marksFetching,
    refetch: refetchMarks,
  } = marks;
  const dates = withPage && posted ? posted.content.dates : NO_DATES;
  const canMake = useCanManageTasks();
  const { tracking, canCreateEvents, ready } = useComingUpTracking(dates);
  const { colourOf } = useEventTypeColours({ enabled: dates.length > 0 });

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
          line:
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
    const record = minutesRecordOf(posted, content);
    const tasksCount = minutesTasksCount(content);
    const writer = posted.created_by ?? posted.posted_by;
    const wrote =
      posted.status === "draft"
        ? MINUTES_PAGE_COPY.draftBy
        : MINUTES_PAGE_COPY.writtenBy;
    return {
      meeting: posted,
      writtenBy: writer ? wrote(memberLabel(nameFor(writer), writer)) : null,
      canEdit: !!posted.can_edit,
      inShort: record.gist && {
        heading: record.gist.heading,
        lines: sectionLines(content[record.gist.key]),
      },
      yours,
      comingUp: minutesComingUpOf(dates, {
        events: tracking.map(({ event }) => event),
        colourOf,
        now,
      }),
      canAdd: canCreateEvents && ready && posted.status === "posted",
      decisions: record.decided ? content.decisions.map(minutesDecisionOf) : [],
      tabled: record.tabled
        ? content.tabled.map((item) => minutesTabledOf(item, now))
        : [],
      parts: [
        ...(tasksCount > 0
          ? [
              {
                part: "tasks" as const,
                label: MINUTES_HEADINGS.tasks,
                count: String(tasksCount),
              },
            ]
          : []),
        ...record.parts,
      ],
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
    dates,
    tracking,
    canCreateEvents,
    ready,
    colourOf,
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
     * Read what only the page itself, and Tasks, draw: the action items'
     * tasks and the events on the calendar for Coming up. Any other part's
     * own page leaves it off.
     */
    page?: boolean;
    /**
     * Start from the whole Minutes list's rows for the event while its own
     * are read (`useMeetings`): the event's page. Off where a row missing
     * from that list would be said to be gone.
     */
    fromList?: boolean;
  },
): EventMinutes {
  const withPage = options?.page ?? true;
  const nowMs = useNow();
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  // Nothing at all while the chapter has meetings switched off
  // (`useMeetingsOn`): the API still answers reads then.
  const on = useMeetingsOn();
  const chapter = useCurrentChapter();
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
  // drafting again over words already there. A failed read shows the words.
  const draftingKnown = drafting.isSuccess || drafting.isError;
  // Once its words have been up they stay to be written, whatever is cleared:
  // the start card never takes the page from under whoever is typing.
  const [writing, setWriting] = useState<string | null>(null);
  const draftMeeting =
    meeting?.status === "draft" &&
    meeting.can_edit &&
    draftingKnown &&
    drafting.data?.status !== "drafting" &&
    (writing === meeting.id ||
      !isMeetingContentEmpty(readMeetingContent(meeting.content)))
      ? meeting
      : null;
  if (draftMeeting && writing !== draftMeeting.id) setWriting(draftMeeting.id);
  const editor = useMinutesEditorOver(draftMeeting, () => read.refetch());
  const answer = usePostedMinutesAnswer(posted, {
    withPage,
    nowMs,
    viewerId,
    nameFor,
  });

  const draftParts = useMemo(
    () =>
      draftMeeting
        ? minutesRecordOf(
            draftMeeting,
            readMeetingContent(draftMeeting.content),
          ).parts.filter(({ part }) => !WRITTEN.includes(part))
        : [],
    [draftMeeting],
  );

  // Off, or the chapter couldn't be read: the page goes on with no minutes.
  if (!on) return { status: "none", reading: onFirstTry(chapter) };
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
  if (draftMeeting && editor) {
    return {
      status: "draft",
      meeting: draftMeeting,
      editor,
      parts: draftParts,
    };
  }
  if (!postedRow) {
    const reading = draftRow
      ? !read.isError &&
        (!meeting || (meeting.status === "draft" && !draftingKnown))
      : // Whose a draft is can't be told before who is reading is known.
        !viewerId && rows.some((row) => row.status === "draft");
    return {
      status: "none",
      reading,
      fromList: list.isPlaceholderData && list.isFetching,
    };
  }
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
 * its page holds the place they may take, which posted minutes fill. Only on
 * the first try, and only until the page has been drawn: minutes posted
 * while someone marks attendance never take it from under them.
 */
export function useEventMinutesComing(
  eventId: string,
  phase: "upcoming" | "live" | "past",
  minutes: EventMinutes,
): boolean {
  const coming =
    phase === "past" &&
    ((minutes.status === "loading" && minutes.coming) ||
      (minutes.status === "none" && !!minutes.reading));
  const [drawnFor, setDrawnFor] = useState<string | null>(null);
  if (!coming && drawnFor !== eventId) setDrawnFor(eventId);
  return coming && drawnFor !== eventId;
}

/**
 * Minutes read by their own id, for posted minutes with no event (#7809):
 * the same reading as the event page's (`usePostedMinutesAnswer`). Minutes that have an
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
  | ({ status: "posted" } & PostedMinutes);

export function useMeetingMinutes(
  meetingId: string,
  options?: { page?: boolean },
): MeetingMinutesView {
  const withPage = options?.page ?? true;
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
    withPage,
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
  // Before what was read earlier: minutes deleted since are still in hand.
  if (statusOf(read.error) === 404) return { status: "none" };
  if (answer) return { status: "posted", ...answer };
  if (meeting) return { status: "elsewhere", meeting };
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

/** A member a transcript names, drawn with their face. */
export interface TranscriptSpeaker {
  userId: string;
  avatarUrl: string | null;
}

/** What a part of the minutes draws on its own page. */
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
      meetingId: string;
      body:
        | { kind: "tasks"; tasks: PostedMinutes["tasks"] }
        | { kind: "lines"; lines: MinutesNoteLine[] }
        | { kind: "topics"; topics: MinutesTopic[] }
        | {
            kind: "transcript";
            turns: TranscriptTurn[];
            /** The member each named voice is, by their name on the roster. */
            speakers: ReadonlyMap<string, TranscriptSpeaker>;
          };
    };

/** The parts that are the minutes' own; the agenda and People are the event's. */
export type MinutesOwnPart = MinutesTextPart | "transcript" | "tasks";

/** Whether a part is read from the minutes, not from their event. */
export const isMinutesOwnPart = (part: MinutesPart): part is MinutesOwnPart =>
  part !== "agenda" && part !== "people";

/**
 * One part of an event's minutes, on its own page: Tasks, Announcements,
 * Discussion by topic, a chapter's officer reports or business, or the
 * transcript. `gone` when these minutes hold no such part.
 */
export function useMinutesPart(
  eventId: string,
  part: MinutesOwnPart,
): MinutesPartPage {
  return useMinutesPartOf(
    useEventMinutes(eventId, { page: part === "tasks" }),
    part,
  );
}

/**
 * A part of posted minutes with no event (#7809), on its own page as an
 * event's is: read by the minutes' id, not their event's. Theirs have no
 * agenda and nobody marked, which is only said once they are read: until
 * then they may have an event, whose own those are.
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
  const minutes = useMeetingMinutes(meetingId, {
    page: part === "tasks",
  });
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

  if (
    minutes.status === "loading" ||
    (minutes.status === "none" && "reading" in minutes && minutes.reading)
  ) {
    return { status: "loading" };
  }
  if (minutes.status === "error") return minutes;
  if (minutes.status === "none" || !isMinutesOwnPart(part)) {
    return { status: "gone" };
  }
  // A draft's part reads as it is stored; posted minutes', as posted.
  const row = minutes.parts.find((entry) => entry.part === part);
  if (!row) return { status: "gone" };
  const meeting = minutes.meeting;
  const head = meetingPartLine(
    meeting.event_name,
    meetingDayLabel(meeting.event_start_time, now),
  );
  const said = {
    status: "ready",
    title: row.label,
    subtitle: head,
    eventName: meeting.event_name,
    meetingId: meeting.id,
  } as const;
  if (part === "tasks") {
    if (minutes.status !== "posted") return { status: "gone" };
    return { ...said, body: { kind: "tasks", tasks: minutes.tasks } };
  }
  if (part === "transcript") {
    const voices = transcriptVoiceCount(turns);
    return {
      ...said,
      subtitle: [
        head,
        row.count,
        voices > 0 ? MINUTES_PAGE_COPY.transcript.voices(voices) : null,
      ]
        .filter(Boolean)
        .join(" · "),
      body: { kind: "transcript", turns, speakers },
    };
  }
  const text = meeting.content[part];
  return {
    ...said,
    body:
      part === "discussion_log"
        ? { kind: "topics", topics: minutesTopics(text) }
        : { kind: "lines", lines: parseMinutesNotes(text, { outline: false }) },
  };
}

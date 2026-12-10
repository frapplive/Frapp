"use client";

import { useMemo } from "react";
import { formatWeekdayDay } from "@repo/formatting";
import {
  MEETING_LIST_COPY,
  MEETING_TYPE_LABELS,
  can,
  eventWebHref,
  guessMeetingType,
  minutesEditorWebHref,
  minutesRowTags,
  minutesStateWho,
  minutesWebHref,
  type MeetingType,
} from "@repo/validation";
import type { ActivityMinutesToWrite } from "./activity-rows";
import { useMeetingsOn } from "./chapter-gates";
import type { FilterRow } from "./filter-rows";
import { matchesWordStarts } from "./fuzzy-match";
import { useActivity } from "./use-activity";
import { useMemberDisplayNames } from "./use-members";
import { useMeetings, type MeetingSummary } from "./use-meetings";
import { usePermissionList, useViewerUserId } from "./use-user";
import type { ResourceDocumentRow, ResourcesPlace } from "./resources-view";

/**
 * Resources › Minutes as one dated list (cutover 3C10 + 3B10, #7302 and
 * #7284; board R7Find): "Resources keeps the Minutes folder, now as one
 * list with the date in every title, newest first. That is for the morning
 * you could not find November 29's" (Paul, 2026-11-30, manifest note
 * `s-r7-paul`). Worked out here once, so web's
 * `resources/resources-minutes.tsx` and the phone's draw one list in the
 * same words and order.
 *
 * - **Posted** comes from the minutes rows the library already holds
 *   (`useDocuments({ minutes: true })`), filed in the Minutes folder and in
 *   every series folder inside it, flattened into one list. Starting from
 *   the filed rows, not `GET /v1/meetings`, keeps the folder's and the row's
 *   own who-can-see lists (`chapter-docs.md` § Who can see). Each row is
 *   joined by its minutes' id to `GET /v1/meetings` for its event and who
 *   posted it.
 * - **Not posted yet** holds the drafts `GET /v1/meetings` returns this
 *   member (their own, and others' where they may read them), where each
 *   stands in the words the minutes rows already use, and, for whoever
 *   records minutes, the meetings that ended in the last 30 days with none
 *   (Activity's `minutes.to_write`), each with Write minutes.
 * - **Files**: anything else in the folder (a chapter's own minutes PDFs,
 *   a folder an officer made) stays under the list, so nothing in the
 *   folder disappears.
 *
 * A series folder (`minutes_series_key` set to the series) is drawn as the
 * same list for that series alone: the dates do the folders' job.
 */

/** The filter over the list (R7Find's switch, in the header's Filter). */
export type MinutesListFilter = "all" | "chapter" | "exec" | "committee";

export const MINUTES_LIST_FILTERS: readonly MinutesListFilter[] = [
  "all",
  "chapter",
  "exec",
  "committee",
];

/** Every word the Minutes list says, on web and on the phone. */
export const MINUTES_LIST_WORDS = {
  notPosted: "Not posted yet",
  posted: "Posted",
  files: "Files",
  folders: "Folders",
  noMinutesYet: "No minutes yet",
  writeMinutes: MEETING_LIST_COPY.writeMinutes,
  postedByYou: "Posted by you",
  postedBy: (name: string) => `Posted by ${name}`,
  /** The filter's row and its options. */
  filter: "Meetings",
  filterLabels: {
    all: "All",
    chapter: MEETING_TYPE_LABELS.chapter,
    exec: MEETING_TYPE_LABELS.exec,
    committee: "Committees",
  } satisfies Record<MinutesListFilter, string>,
  /** An option with its count: "Chapter 13". */
  filterOption: (label: string, count: number) =>
    `${label} ${count.toLocaleString("en-US")}`,
  /** Nothing yet: the folder holds no minutes and nothing waits. */
  empty: "No minutes yet. Minutes are filed here once they're posted.",
  /** A search or a filter that leaves nothing. */
  noMatches: "No minutes match",
  clearFilter: "Show all minutes",
} as const;

/** One row of the list. */
export type MinutesListRow =
  | {
      kind: "posted";
      key: string;
      /** The library's row that files these minutes. */
      doc: ResourceDocumentRow;
      meetingId: string;
      /** The meeting's event, when it has one this member can see. */
      eventId: string | null;
      type: MeetingType;
      title: string;
      meta: string;
      gist: string | null;
      at: string;
    }
  | {
      kind: "draft";
      key: string;
      meetingId: string;
      eventId: string | null;
      type: MeetingType;
      title: string;
      meta: string;
      gist: string | null;
      at: string;
    }
  | {
      kind: "to-write";
      key: string;
      /** The event the minutes would be started on. */
      event: { id: string; name: string };
      type: MeetingType;
      title: string;
      meta: string;
      gist: null;
      at: string;
    };

export type MinutesList = {
  /** Drafts and meetings with none yet, newest meeting first. */
  notPosted: MinutesListRow[];
  /** Posted minutes, newest meeting first. */
  posted: MinutesListRow[];
  /** Files in the folder that are no minutes, newest change first. */
  files: ResourceDocumentRow[];
  /** Folders in it that are no series folder (one an officer made). */
  folders: ResourcesPlace[];
  /** How many rows each filter keeps, before the search. */
  counts: Record<MinutesListFilter, number>;
  /** Every row before the filter and the search: none means day one. */
  total: number;
};

/** Whether a place is the chapter's Minutes folder or a series folder in it. */
export function isMinutesPlace(
  place: ResourcesPlace | null | undefined,
): boolean {
  return !!place?.folder?.minutes_series_key;
}

/** "Chapter, Sunday, November 29": the meeting, then its day. */
export function minutesListTitle(
  name: string,
  startTime: string,
  now: Date,
): string {
  const day = formatWeekdayDay(startTime, now);
  return day ? `${name}, ${day}` : name;
}

/** The filter a meeting type falls under; Other is only under All. */
function filterOf(type: MeetingType): MinutesListFilter | null {
  return type === "other" ? null : type;
}

function time(iso: string): number {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? Number.NEGATIVE_INFINITY : at;
}

function byNewest(a: { at: string }, b: { at: string }): number {
  return time(b.at) - time(a.at);
}

/**
 * The folder's contents, flattened through its series folders: minutes
 * rows, other files, and folders that are no series folder.
 */
function gather(
  place: ResourcesPlace,
  out: {
    minutes: ResourceDocumentRow[];
    files: ResourceDocumentRow[];
    folders: ResourcesPlace[];
  },
) {
  for (const doc of place.files) {
    if (doc.meeting_id) out.minutes.push(doc);
    else out.files.push(doc);
  }
  for (const inside of place.folders) {
    if (inside.folder?.minutes_series_key) gather(inside, out);
    else out.folders.push(inside);
  }
}

export type MinutesListInput = {
  place: ResourcesPlace;
  /** `GET /v1/meetings`, or undefined while it loads or when it is off. */
  meetings: readonly MeetingSummary[] | undefined;
  /** For whoever records minutes: meetings that ended with none. */
  toWrite: readonly ActivityMinutesToWrite[];
  viewerId: string | null | undefined;
  nameFor: (userId: string) => string | null | undefined;
  now: Date;
  filter: MinutesListFilter;
  query: string;
};

/** The list, worked out from plain rows: see the module's comment. */
export function minutesList({
  place,
  meetings,
  toWrite,
  viewerId,
  nameFor,
  now,
  filter,
  query,
}: MinutesListInput): MinutesList {
  const seriesKey = place.folder?.minutes_series_key ?? null;
  const atRoot = seriesKey === "root";
  const found = {
    minutes: [] as ResourceDocumentRow[],
    files: [] as ResourceDocumentRow[],
    folders: [] as ResourcesPlace[],
  };
  gather(place, found);
  const byId = new Map(
    (meetings ?? []).map((meeting) => [meeting.id, meeting]),
  );

  const posted: MinutesListRow[] = [];
  const postedIds = new Set<string>();
  for (const doc of found.minutes) {
    // A server from before #5949's `minutes` names the row by its title
    // and the day it was filed.
    const minutes = doc.minutes ?? {
      event_name: doc.title,
      event_start_time: doc.created_at,
      meeting_type: "other" as const,
      decision_count: 0,
      action_item_count: 0,
      recorded: false,
      gist: null,
    };
    const meetingId = doc.meeting_id!;
    // A minutes row is filed once; a copy left behind by a move is one row.
    if (postedIds.has(meetingId)) continue;
    postedIds.add(meetingId);
    const meeting = byId.get(meetingId);
    const tags = minutesRowTags({
      status: "posted",
      recorded: minutes.recorded,
      decision_count: minutes.decision_count,
      action_item_count: minutes.action_item_count,
    }).map((tag) => tag.label);
    const by = meeting?.created_by;
    if (by) {
      const name = by === viewerId ? null : nameFor(by);
      if (by === viewerId) tags.push(MINUTES_LIST_WORDS.postedByYou);
      else if (name) tags.push(MINUTES_LIST_WORDS.postedBy(name));
    }
    posted.push({
      kind: "posted",
      key: `posted:${meetingId}`,
      doc,
      meetingId,
      eventId: meeting?.event_id ?? null,
      type: minutes.meeting_type,
      title: minutesListTitle(
        minutes.event_name,
        minutes.event_start_time,
        now,
      ),
      meta: tags.join(" · "),
      gist: minutes.gist ?? null,
      at: minutes.event_start_time,
    });
  }

  const notPosted: MinutesListRow[] = [];
  for (const meeting of meetings ?? []) {
    if (meeting.status !== "draft") continue;
    // A series folder lists its own series' drafts; the Minutes folder all.
    if (!atRoot && meeting.series_key !== seriesKey) continue;
    const who = minutesStateWho(meeting, viewerId, nameFor);
    notPosted.push({
      kind: "draft",
      key: `draft:${meeting.id}`,
      meetingId: meeting.id,
      eventId: meeting.event_id,
      type: meeting.meeting_type,
      title: minutesListTitle(
        meeting.event_name,
        meeting.event_start_time,
        now,
      ),
      meta: minutesRowTags(meeting, who)
        .map((tag) => tag.label)
        .join(" · "),
      gist: meeting.gist ?? null,
      at: meeting.event_start_time,
    });
  }
  // Activity's rows carry no series, so they wait in the Minutes folder.
  if (atRoot) {
    const started = new Set(
      (meetings ?? []).map((meeting) => meeting.event_id).filter(Boolean),
    );
    for (const meeting of toWrite) {
      if (started.has(meeting.event_id)) continue;
      notPosted.push({
        kind: "to-write",
        key: `write:${meeting.event_id}`,
        event: { id: meeting.event_id, name: meeting.name },
        type: guessMeetingType(meeting.name),
        title: minutesListTitle(meeting.name, meeting.start_time, now),
        meta: MINUTES_LIST_WORDS.noMinutesYet,
        gist: null,
        at: meeting.start_time,
      });
    }
  }
  notPosted.sort(byNewest);
  posted.sort(byNewest);

  const every = [...notPosted, ...posted];
  const counts: Record<MinutesListFilter, number> = {
    all: every.length,
    chapter: 0,
    exec: 0,
    committee: 0,
  };
  for (const row of every) {
    const at = filterOf(row.type);
    if (at) counts[at] += 1;
  }
  // Search reads a row's title and the first line of In short (the gist),
  // never the minutes themselves (#7284).
  const keeps = (row: MinutesListRow) =>
    (filter === "all" || filterOf(row.type) === filter) &&
    matchesWordStarts(row.gist ? `${row.title} ${row.gist}` : row.title, query);

  return {
    notPosted: notPosted.filter(keeps),
    posted: posted.filter(keeps),
    files: [...found.files].sort(
      (a, b) =>
        time(b.drive_modified_at || b.created_at) -
        time(a.drive_modified_at || a.created_at),
    ),
    folders: found.folders,
    counts,
    total: every.length,
  };
}

/**
 * The minutes this member may read (`GET /v1/meetings`) by their id, for a
 * Resources row that files them: Resources' menu opens them on their
 * meeting's page, and the Minutes list names who posted them. Read only
 * while the meetings module is on, which the read refuses otherwise.
 */
export function useMinutesMeetings(options?: { enabled?: boolean }): {
  meetings: readonly MeetingSummary[] | undefined;
  byId: ReadonlyMap<string, MeetingSummary>;
} {
  const on = useMeetingsOn();
  const query = useMeetings({ enabled: on && (options?.enabled ?? true) });
  const meetings = query.data;
  const byId = useMemo(
    () => new Map((meetings ?? []).map((meeting) => [meeting.id, meeting])),
    [meetings],
  );
  return { meetings, byId };
}

/** Where a press on minutes goes, on web and the phone alike. */
export type MinutesOpening =
  /** Posted minutes: their meeting's page in the new look (3B2). */
  | { kind: "event"; eventId: string }
  /** A draft: the one-page editor (3B6). */
  | { kind: "editor"; meetingId: string }
  /** Minutes whose meeting is gone, or not read yet: today's page. */
  | { kind: "today"; meetingId: string };

export function minutesOpening(
  meetingId: string,
  meeting: Pick<MeetingSummary, "event_id" | "status"> | undefined,
): MinutesOpening {
  if (meeting?.status === "draft") return { kind: "editor", meetingId };
  if (meeting?.event_id) return { kind: "event", eventId: meeting.event_id };
  return { kind: "today", meetingId };
}

/**
 * Minutes' address on the web, for web's rows and both apps' Copy link:
 * posted minutes on their meeting's page, whose Summary tab they open on
 * (3B2), a draft in the one-page editor (3B6), and minutes whose meeting is
 * gone on today's `/meetings/<id>`. An event's `/events?event=<id>` opens
 * on either app.
 */
export function minutesOpeningWebHref(opening: MinutesOpening): string {
  switch (opening.kind) {
    case "event":
      return eventWebHref(opening.eventId);
    case "editor":
      return minutesEditorWebHref(opening.meetingId);
    case "today":
      return minutesWebHref(opening.meetingId);
  }
}

/** Where a list row goes when pressed; Write minutes starts them instead. */
export function minutesRowOpening(
  row: Exclude<MinutesListRow, { kind: "to-write" }>,
): MinutesOpening {
  if (row.kind === "draft") return { kind: "editor", meetingId: row.meetingId };
  return row.eventId
    ? { kind: "event", eventId: row.eventId }
    : { kind: "today", meetingId: row.meetingId };
}

/**
 * The Minutes list for a place: the reads it needs (the minutes list, the
 * roster's names, and Activity's meetings with none for whoever records
 * minutes), and the list for the filter and the search.
 */
export function useMinutesList({
  place,
  filter,
  query,
  now,
}: {
  place: ResourcesPlace | null;
  filter: MinutesListFilter;
  query: string;
  now: Date;
}): MinutesList | null {
  const enabled = isMinutesPlace(place);
  const { meetings } = useMinutesMeetings({ enabled });
  const permissions = usePermissionList();
  const meetingsOn = useMeetingsOn();
  const records = can("meetings:record", permissions) && meetingsOn;
  const activity = useActivity({ enabled: enabled && records, inFront: false });
  const toWrite = activity.data?.minutes?.to_write;
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  return useMemo(
    () =>
      place && enabled
        ? minutesList({
            place,
            meetings,
            toWrite: records ? (toWrite ?? []) : [],
            viewerId,
            nameFor,
            now,
            filter,
            query,
          })
        : null,
    [
      place,
      enabled,
      meetings,
      records,
      toWrite,
      viewerId,
      nameFor,
      now,
      filter,
      query,
    ],
  );
}

/**
 * R7Find's All | Chapter | Exec | Committees, as the header's Filter row
 * (Paul's 2026-12-01 ruling: no switch over a list; plan 161), each option
 * with how many it keeps. Its chip says the type alone.
 */
export function minutesFilterRow({
  counts,
  value,
  onChange,
}: {
  counts: Record<MinutesListFilter, number>;
  value: MinutesListFilter;
  onChange: (value: MinutesListFilter) => void;
}): FilterRow {
  return {
    key: "meeting-type",
    label: MINUTES_LIST_WORDS.filter,
    options: MINUTES_LIST_FILTERS.map((filter) => ({
      value: filter,
      label: MINUTES_LIST_WORDS.filterOption(
        MINUTES_LIST_WORDS.filterLabels[filter],
        counts[filter],
      ),
      short: MINUTES_LIST_WORDS.filterLabels[filter],
    })),
    value,
    anyValue: "all",
    onChange: (next) =>
      onChange(
        (MINUTES_LIST_FILTERS as readonly string[]).includes(next)
          ? (next as MinutesListFilter)
          : "all",
      ),
  };
}

"use client";

import { useMemo } from "react";
import { formatWeekdayDay } from "@repo/formatting";
import {
  MEETING_LIST_COPY,
  MEETING_TYPE_LABELS,
  can,
  eventWebHref,
  guessMeetingType,
  meetingMinutesWebHref,
  minutesEditorWebHref,
  minutesRowTags,
  minutesStateWho,
  minutesWebHref,
  MINUTES_ROOT_SERIES_KEY,
  MINUTES_TYPE_PARAM_VALUE,
  type MeetingType,
} from "@repo/validation";
import type { ActivityMinutesToWrite } from "./activity-rows";
import { useMeetingsOn } from "./chapter-gates";
import { minutesDocumentFacts } from "./document-library";
import type { FilterRow } from "./filter-rows";
import { matchesWordStarts } from "./fuzzy-match";
import { changedTime, documentChangedAt } from "./resources-browse";
import { useActivity } from "./use-activity";
import { useMemberDisplayNames } from "./use-members";
import { useMeetings, type MeetingSummary } from "./use-meetings";
import { usePermissionList, useViewerUserId } from "./use-user";
import {
  placeFromParam,
  type ResourceDocumentRow,
  type ResourcesIndex,
  type ResourcesPlace,
} from "./resources-view";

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
 *   joined by its minutes' id to `GET /v1/meetings` for its event. R7Find's
 *   "Posted by" is left out: that read carries who started the minutes,
 *   not who posted them (`posted_by` is on the single read only).
 * - **Not posted yet** holds the drafts `GET /v1/meetings` returns this
 *   member (their own, and others' where they may read them), where each
 *   stands in the words the minutes rows already use, and, for whoever
 *   records minutes, the meetings that ended in the last 30 days with none
 *   (Activity's `minutes.to_write`), each with Write minutes.
 * - **Series**: the series folders in it, each a row with its own menu
 *   (rename, who can see), opening the same list for that series alone.
 * - **Files**: anything else in the folder (a chapter's own minutes PDFs,
 *   a folder an officer made) stays under the list, so nothing in the
 *   folder disappears. The search reads their names too.
 */

/** The filter over the list (R7Find's switch, in the header's Filter). */
export type MinutesListFilter = "all" | "chapter" | "exec" | "committee";

const MINUTES_LIST_FILTERS: readonly MinutesListFilter[] = [
  "all",
  "chapter",
  "exec",
  "committee",
];

/** Every word the Minutes list says, on web and on the phone. */
export const MINUTES_LIST_WORDS = {
  notPosted: "Drafts",
  posted: "Posted",
  files: "Files",
  folders: "Folders",
  noMinutesYet: "No minutes yet",
  writeMinutes: MEETING_LIST_COPY.writeMinutes,
  series: "Series",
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
  loading: "Loading minutes",
  cantLoad: "Minutes didn't load",
  /** A search or a filter that leaves nothing. */
  noMatches: "Nothing here matches",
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
      /** The minutes are read and have no event: their own page (#7809). */
      noEvent: boolean;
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
  /** The series folders directly in it, each opening its own list. */
  series: ResourcesPlace[];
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


/**
 * The chapter's Minutes folder, which every series folder sits in, or null
 * when this member's library holds none (no minutes filed yet, or none they
 * may see). Found by its key, never its name, which an officer may change.
 */
export function minutesRootPlace(index: ResourcesIndex): ResourcesPlace | null {
  for (const place of index.byKey.values()) {
    if (place.folder?.minutes_series_key === MINUTES_ROOT_SERIES_KEY) {
      return place;
    }
  }
  return null;
}

/**
 * The place a Resources address stands in: `?folder=` as `placeFromParam`
 * reads it, and, with no folder named, today's Minutes view
 * (`?type=minutes`, `DOCUMENTS_TYPE_PARAM`; 3C13, #7305) as the Minutes
 * folder. That one dated list already flattens every series folder in it,
 * so a chapter with several series lands on all of them at once. Without
 * a Minutes folder the link opens the top, as an unknown type does.
 */
export function placeFromAddress(
  index: ResourcesIndex,
  folder: string | null | undefined,
  type: string | null | undefined,
): ResourcesPlace | null | undefined {
  if ((folder === null || folder === undefined) && type === MINUTES_TYPE_PARAM_VALUE) {
    return minutesRootPlace(index) ?? undefined;
  }
  return placeFromParam(index, folder);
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
  return changedTime(iso) ?? Number.NEGATIVE_INFINITY;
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
  const atRoot = seriesKey === MINUTES_ROOT_SERIES_KEY;
  const found = {
    minutes: [] as ResourceDocumentRow[],
    files: [] as ResourceDocumentRow[],
    folders: [] as ResourcesPlace[],
  };
  gather(place, found);
  const series = place.folders.filter(
    (inside) => !!inside.folder?.minutes_series_key,
  );
  const byId = new Map(
    (meetings ?? []).map((meeting) => [meeting.id, meeting]),
  );

  const posted: MinutesListRow[] = [];
  const postedIds = new Set<string>();
  for (const doc of found.minutes) {
    // A server from before #5949's `minutes` names the row by its title
    // and the day it was filed.
    const minutes = doc.minutes ?? {
      meeting_id: doc.meeting_id!,
      other_label: null,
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
    posted.push({
      kind: "posted",
      key: `posted:${meetingId}`,
      doc,
      meetingId,
      eventId: meeting?.event_id ?? null,
      noEvent: !!meeting && !meeting.event_id,
      type: minutes.meeting_type,
      title: minutesListTitle(
        minutes.event_name,
        minutes.event_start_time,
        now,
      ),
      meta: minutesDocumentFacts(minutes).join(" · "),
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

  // The folder's other things have no meeting type: a type filter leaves
  // them out, and the search reads their names.
  const others = filter === "all";
  const named = (label: string) => others && matchesWordStarts(label, query);

  return {
    notPosted: notPosted.filter(keeps),
    posted: posted.filter(keeps),
    files: found.files
      .filter((doc) => named(doc.title))
      .sort(
        (a, b) => time(documentChangedAt(b)) - time(documentChangedAt(a)),
      ),
    folders: found.folders.filter((inside) => named(inside.label)),
    series: series.filter((inside) => named(inside.label)),
    counts,
    total: every.length,
  };
}

/**
 * The minutes this member may read (`GET /v1/meetings`) by their id, for a
 * Resources row that files them: Resources' menu opens them on their
 * meeting's page, and the Minutes list finds their event. Read only while
 * the meetings module is on, which the read refuses otherwise, and only
 * where some minutes are in reach (`enabled`). `settled` once there is
 * nothing more to wait for: read, failed, or not read at all.
 */
export function useMinutesMeetings(options?: { enabled?: boolean }): {
  meetings: readonly MeetingSummary[] | undefined;
  byId: ReadonlyMap<string, MeetingSummary>;
  settled: boolean;
  /** The read failed, with nothing kept from before. */
  failed: boolean;
  refetch: () => void;
} {
  const on = useMeetingsOn();
  const enabled = on && (options?.enabled ?? true);
  const query = useMeetings({ enabled });
  const meetings = query.data;
  const byId = useMemo(
    () => new Map((meetings ?? []).map((meeting) => [meeting.id, meeting])),
    [meetings],
  );
  return {
    meetings,
    byId,
    settled: !enabled || meetings !== undefined || query.isError,
    failed: enabled && meetings === undefined && query.isError,
    refetch: () => void query.refetch(),
  };
}

/** Where a press on minutes goes, on web and the phone alike. */
export type MinutesOpening =
  /** Posted minutes: their meeting's page in the new look (3B2). */
  | { kind: "event"; eventId: string }
  /** A draft: the one-page editor (3B6). */
  | { kind: "editor"; meetingId: string }
  /**
   * Posted minutes with no event: their own page in the new look, the
   * event page's tabs and suggested-task card under their title (#7809).
   */
  | { kind: "meeting"; meetingId: string }
  /** Minutes not read yet, or whose read failed: today's page. */
  | { kind: "today"; meetingId: string };

export function minutesOpening(
  meetingId: string,
  meeting: Pick<MeetingSummary, "event_id" | "status"> | undefined,
): MinutesOpening {
  if (meeting?.status === "draft") return { kind: "editor", meetingId };
  if (meeting?.event_id) return { kind: "event", eventId: meeting.event_id };
  if (meeting?.status === "posted") return { kind: "meeting", meetingId };
  return { kind: "today", meetingId };
}

/**
 * Minutes' address on the web, for web's rows and Resources' Open:
 * posted minutes on their meeting's page, whose Summary tab they open on
 * (3B2), a draft in the one-page editor (3B6), and minutes whose meeting is
 * gone on today's `/meetings/<id>`. Copy link gives `/meetings/<id>`
 * itself, which names the minutes whatever has loaded.
 */
export function minutesOpeningWebHref(opening: MinutesOpening): string {
  switch (opening.kind) {
    case "event":
      return eventWebHref(opening.eventId);
    case "editor":
      return minutesEditorWebHref(opening.meetingId);
    case "meeting":
      return meetingMinutesWebHref(opening.meetingId);
    case "today":
      return minutesWebHref(opening.meetingId);
  }
}

/** Where a list row goes when pressed; Write minutes starts them instead. */
export function minutesRowOpening(
  row: Exclude<MinutesListRow, { kind: "to-write" }>,
): MinutesOpening {
  if (row.kind === "draft") return { kind: "editor", meetingId: row.meetingId };
  if (row.eventId) return { kind: "event", eventId: row.eventId };
  return row.noEvent
    ? { kind: "meeting", meetingId: row.meetingId }
    : { kind: "today", meetingId: row.meetingId };
}

/** How the reads behind the Minutes list stand. */
export type MinutesReads = "waiting" | "failed" | "read";

/**
 * The Minutes list for a place: the reads it needs (the minutes list, the
 * roster's names, and Activity's meetings with none for whoever records
 * minutes), and the list for the filter and the search. `reread` reads the
 * minutes and Activity again, for a Write minutes that found them already
 * started, so the stale offer leaves.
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
}): {
  list: MinutesList | null;
  /** Whether what isn't in the library yet (drafts, minutes to write) is read. */
  reads: MinutesReads;
  reread: () => void;
} {
  const enabled = isMinutesPlace(place);
  const minutes = useMinutesMeetings({ enabled });
  const meetings = minutes.meetings;
  const permissions = usePermissionList();
  const meetingsOn = useMeetingsOn();
  const records = can("meetings:record", permissions) && meetingsOn;
  const activity = useActivity({ enabled: enabled && records, inFront: false });
  const toWrite = activity.data?.minutes?.to_write;
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const list = useMemo(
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
  const activityFailed = records && !activity.data && activity.isError;
  const activityWaits = enabled && records && !activity.data;
  return {
    list,
    reads:
      minutes.failed || activityFailed
        ? "failed"
        : minutes.settled && !activityWaits
          ? "read"
          : "waiting",
    reread: () => {
      minutes.refetch();
      if (records) void activity.refetch();
    },
  };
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

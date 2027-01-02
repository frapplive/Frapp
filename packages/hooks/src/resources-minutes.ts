"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  formatDayStub,
  formatMonthHeading,
  formatWeekdayDay,
} from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import {
  MEETING_LIST_COPY,
  MEETING_TYPE_LABELS,
  can,
  eventWebHref,
  guessMeetingType,
  isMinutesFolderName,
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
import { useKeptShell } from "./kept-shell";
import {
  isMinutesDocument,
  minutesDocumentFacts,
} from "./document-library";
import type { FilterRow } from "./filter-rows";
import { matchesWordStarts } from "./fuzzy-match";
import { changedTime, documentChangedAt } from "./resources-browse";
import { useActivity } from "./use-activity";
import { useEventTypeColours, type EventTypeColours } from "./use-event-types";
import { useMemberDisplayNames } from "./use-members";
import { useMeetings, type MeetingSummary } from "./use-meetings";
import { usePermissionList, useViewerUserId } from "./use-user";
import {
  placeFromParam,
  type ResourceDocumentRow,
  type ResourcesIndex,
  type ResourcesPlace,
} from "./resources-view";
import { newestMinutes } from "./resources-top";
import { stillDocuments } from "./kept-lists";
import { buildResourceIndex } from "./resources-browse";

/**
 * Resources' meetings as dated tickets, newest first ("for the morning you
 * could not find November 29's"; Paul, 2026-11-30), each in its event's
 * type's colour with what happened in a few lines (Paul, 2026-12-26).
 * Worked out here once, so web's `resources/resources-minutes.tsx` and the
 * phone's draw one list in the same words and order.
 *
 * - **Posted** comes from the minutes rows the library already holds
 *   (`useDocuments({ minutes: true })`), filed in the Minutes folder and in
 *   every series folder inside it, flattened into one list. Starting from
 *   the filed rows, not `GET /v1/meetings`, keeps the folder's and the row's
 *   own who-can-see lists (`chapter-docs.md` § Who can see). Each row is
 *   joined by its minutes' id to `GET /v1/meetings` for its event and its
 *   event's type.
 * - **Being written** holds the drafts `GET /v1/meetings` returns this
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

/** The filter over the list, in the header's Filter. */
export type MinutesListFilter = "all" | "chapter" | "exec" | "committee";

const MINUTES_LIST_FILTERS: readonly MinutesListFilter[] = [
  "all",
  "chapter",
  "exec",
  "committee",
];

/** Every word the meetings say, on web and on the phone. */
export const MINUTES_LIST_WORDS = {
  /** The page they are all on, and the word over one on Resources' top. */
  meetings: "Meetings",
  lastMeeting: "Last meeting",
  allMeetings: "All meetings",
  search: "Search meetings",
  beingWritten: "Being written",
  posted: "Posted",
  files: "Files",
  folders: "Folders",
  noMinutesYet: "No minutes yet",
  /** A ticket's own button, and what it says aloud. */
  finish: "Finish",
  finishLabel: (meeting: string) => `Finish the minutes for ${meeting}`,
  write: "Write",
  writeLabel: (meeting: string) =>
    `${MEETING_LIST_COPY.writeMinutes} for ${meeting}`,
  /** Before a decision a search found a meeting by. */
  decided: (decision: string) => `Decided: ${decision}`,
  showAll: (count: number) => `Show all ${count.toLocaleString("en-US")}`,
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

/** What every ticket on the list says, whatever it is for. */
type MinutesTicket = {
  key: string;
  type: MeetingType;
  /** The meeting's name; its day is on the stub. */
  title: string;
  /** Its name and its day written out, what its buttons are named by. */
  named: string;
  /** The whole ticket said aloud, its day written out. */
  label: string;
  day: { month: string; date: string };
  /** Where it stands, or what it holds when it has no lines of its own. */
  line: string | null;
  /** What happened, or in a search the line that matched. */
  points: readonly string[];
  color: TicketColour;
  at: string;
};

/** Posted minutes, by the library's row that files them. */
export type PostedMinutesRow = MinutesTicket & {
  kind: "posted";
  doc: ResourceDocumentRow;
  meetingId: string;
  /** The meeting's event, when it has one this member can see. */
  eventId: string | null;
  /** The minutes are read and have no event: their own page (#7809). */
  noEvent: boolean;
};

/** One row of the list. */
export type MinutesListRow =
  | PostedMinutesRow
  | (MinutesTicket & {
      kind: "draft";
      meetingId: string;
      eventId: string | null;
      /** The viewer's own, which its ticket offers to finish. */
      mine: boolean;
    })
  | (MinutesTicket & {
      kind: "to-write";
      /** The event the minutes would be started on. */
      event: { id: string; name: string };
    });

export type MinutesList = {
  /** Drafts and meetings with none yet, newest meeting first. */
  notPosted: MinutesListRow[];
  /** Posted minutes, newest meeting first. */
  posted: PostedMinutesRow[];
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
 * What the page of a minutes place is called. The chapter's Minutes folder
 * is "Meetings", unless an officer gave it a name of their own; a series
 * goes by its own.
 */
export function minutesPlaceName(place: ResourcesPlace): string {
  return place.folder?.minutes_series_key === MINUTES_ROOT_SERIES_KEY &&
    isMinutesFolderName(place.label)
    ? MINUTES_LIST_WORDS.meetings
    : place.label;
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

/** "Chapter, Sunday, November 29": the meeting, then its day, said aloud. */
function meetingOnDay(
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

/** What a ticket's words are worked out from. */
type MinutesWords = {
  colourOf: EventTypeColours;
  now: Date;
  /** Looked for, so the line that matched is the one shown. */
  query: string;
};

/** What the minutes themselves said: a few lines, then each decision. */
type MinutesSaid = {
  gist: string | null;
  in_short?: string[];
  decided?: string[];
};

const inShort = ({ in_short, gist }: MinutesSaid): readonly string[] =>
  in_short ?? (gist ? [gist] : []);

/**
 * A meeting's ticket, and whether the search keeps it. The search reads its
 * name, its day, its In short lines and what it decided (never the minutes
 * themselves, #7284); found by a line, the ticket shows that line.
 */
function meetingTicket(
  meeting: {
    name: string;
    at: string;
    line: string | null;
    said: MinutesSaid | null;
    /** The lines show only where the ticket has room for them. */
    points: boolean;
    color: TicketColour;
  },
  { now, query }: MinutesWords,
) {
  const { name, at, said } = meeting;
  const spoken = meetingOnDay(name, at, now);
  const lines = said ? inShort(said) : [];
  const decided = said?.decided ?? [];
  const match =
    query.trim() && !matchesWordStarts(spoken, query)
      ? (lines.find((line) => matchesWordStarts(line, query)) ??
        decided
          .filter((line) => matchesWordStarts(line, query))
          .map(MINUTES_LIST_WORDS.decided)[0])
      : undefined;
  const points = match ? [match] : meeting.points ? lines : [];
  const line = points.length > 0 && meeting.points ? null : meeting.line;
  return {
    found: matchesWordStarts([spoken, ...lines, ...decided].join(" "), query),
    ticket: {
      title: name,
      named: spoken,
      label: [spoken, line, ...points].filter(Boolean).join(", "),
      day: formatDayStub(at),
      line: line || null,
      points,
      color: meeting.color,
      at,
    },
  };
}

/** Posted minutes as their ticket, from the row that files them. */
function postedMinutes(
  doc: ResourceDocumentRow & { meeting_id: string },
  meeting: MeetingSummary | undefined,
  words: MinutesWords,
): { row: PostedMinutesRow; found: boolean } {
  // A server from before #5949's `minutes` names the row by its title and
  // the day it was filed.
  const minutes = doc.minutes ?? {
    meeting_id: doc.meeting_id,
    other_label: null,
    event_name: doc.title,
    event_start_time: doc.created_at,
    meeting_type: "other" as const,
    decision_count: 0,
    action_item_count: 0,
    recorded: false,
    gist: null,
  };
  const { ticket, found } = meetingTicket(
    {
      name: minutes.event_name,
      at: minutes.event_start_time,
      line: minutesDocumentFacts(minutes).join(" · "),
      said: minutes,
      points: true,
      color: words.colourOf(meeting?.event_type_id),
    },
    words,
  );
  return {
    found,
    row: {
      ...ticket,
      kind: "posted",
      key: `posted:${doc.meeting_id}`,
      doc,
      meetingId: doc.meeting_id,
      eventId: meeting?.event_id ?? null,
      noEvent: !!meeting && !meeting.event_id,
      type: minutes.meeting_type,
    },
  };
}

export type MinutesListInput = {
  place: ResourcesPlace;
  /** `GET /v1/meetings`, or undefined while it loads or when it is off. */
  meetings: readonly MeetingSummary[] | undefined;
  /** For whoever records minutes: meetings that ended with none. */
  toWrite: readonly ActivityMinutesToWrite[];
  viewerId: string | null | undefined;
  nameFor: (userId: string) => string | null | undefined;
  colourOf: EventTypeColours;
  now: Date;
  filter: MinutesListFilter;
  query: string;
};

/** Someone's draft, which says whose it is and is plain until it's posted. */
function draftMinutes(
  meeting: MeetingSummary,
  { viewerId, nameFor }: Pick<MinutesListInput, "viewerId" | "nameFor">,
  words: MinutesWords,
): { row: Extract<MinutesListRow, { kind: "draft" }>; found: boolean } {
  const who = minutesStateWho(meeting, viewerId, nameFor);
  const { ticket, found } = meetingTicket(
    {
      name: meeting.event_name,
      at: meeting.event_start_time,
      // How much is in it so far is for whoever opens it.
      line: minutesRowTags(meeting, who)
        .filter(({ key }) => key !== "decisions" && key !== "actionItems")
        .map((tag) => tag.label)
        .join(" · "),
      said: meeting,
      points: false,
      color: "plain",
    },
    words,
  );
  return {
    found,
    row: {
      ...ticket,
      kind: "draft",
      key: `draft:${meeting.id}`,
      meetingId: meeting.id,
      eventId: meeting.event_id,
      mine: !!viewerId && meeting.created_by === viewerId,
      type: meeting.meeting_type,
    },
  };
}

/** The list, worked out from plain rows: see the module's comment. */
export function minutesList({
  place,
  meetings,
  toWrite,
  viewerId,
  nameFor,
  colourOf,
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

  const words: MinutesWords = { colourOf, now, query };

  // Every row is counted; the filter and the search choose what shows.
  const every: { row: MinutesListRow; found: boolean }[] = [];
  const postedIds = new Set<string>();
  for (const doc of found.minutes) {
    // A minutes row is filed once; a copy left behind by a move is one row.
    if (!isMinutesDocument(doc) || postedIds.has(doc.meeting_id)) continue;
    postedIds.add(doc.meeting_id);
    every.push(postedMinutes(doc, byId.get(doc.meeting_id), words));
  }

  for (const meeting of meetings ?? []) {
    if (meeting.status !== "draft") continue;
    // A series folder lists its own series' drafts; the Minutes folder all.
    if (!atRoot && meeting.series_key !== seriesKey) continue;
    every.push(draftMinutes(meeting, { viewerId, nameFor }, words));
  }
  // Activity's rows carry no series, so they wait in the Minutes folder.
  if (atRoot) {
    const started = new Set(
      (meetings ?? []).map((meeting) => meeting.event_id).filter(Boolean),
    );
    for (const meeting of toWrite) {
      if (started.has(meeting.event_id)) continue;
      const { ticket, found: matches } = meetingTicket(
        {
          name: meeting.name,
          at: meeting.start_time,
          line: MINUTES_LIST_WORDS.noMinutesYet,
          said: null,
          points: false,
          color: "plain",
        },
        words,
      );
      every.push({
        found: matches,
        row: {
          ...ticket,
          kind: "to-write",
          key: `write:${meeting.event_id}`,
          event: { id: meeting.event_id, name: meeting.name },
          type: guessMeetingType(meeting.name),
        },
      });
    }
  }
  every.sort((a, b) => byNewest(a.row, b.row));

  const counts: Record<MinutesListFilter, number> = {
    all: every.length,
    chapter: 0,
    exec: 0,
    committee: 0,
  };
  for (const { row } of every) {
    const at = filterOf(row.type);
    if (at) counts[at] += 1;
  }
  const kept = every
    .filter(
      ({ row, found: matches }) =>
        matches && (filter === "all" || filterOf(row.type) === filter),
    )
    .map(({ row }) => row);

  // The folder's other things have no meeting type: a type filter leaves
  // them out, and the search reads their names.
  const others = filter === "all";
  const named = (label: string) => others && matchesWordStarts(label, query);

  return {
    notPosted: kept.filter((row) => row.kind !== "posted"),
    posted: kept.filter((row) => row.kind === "posted"),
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

/** Posted minutes under the month they were in, each with how many it has. */
export function minutesMonths(
  rows: readonly PostedMinutesRow[],
  now: Date,
  shown = rows.length,
): { month: string; count: number; rows: PostedMinutesRow[] }[] {
  const months: { month: string; count: number; rows: PostedMinutesRow[] }[] =
    [];
  rows.forEach((row, at) => {
    const month = formatMonthHeading(row.at, now) ?? MINUTES_LIST_WORDS.posted;
    let last = months.at(-1);
    if (last?.month !== month) {
      if (at >= shown) return;
      last = { month, count: 0, rows: [] };
      months.push(last);
    }
    last.count += 1;
    if (at < shown) last.rows.push(row);
  });
  return months;
}

/** How many posted meetings show before Show all. */
export const MINUTES_SHOWN = 24;

/**
 * The minutes among a search's documents, as their tickets, each with the
 * line it was found by.
 */
export function minutesFound(
  docs: readonly ResourceDocumentRow[],
  byId: ReadonlyMap<string, MeetingSummary>,
  words: MinutesWords,
): PostedMinutesRow[] {
  return docs
    .filter(isMinutesDocument)
    .map((doc) => postedMinutes(doc, byId.get(doc.meeting_id), words).row)
    .sort(byNewest);
}

/**
 * A read that won't answer for now: it failed, or it is paused with no
 * connection. What the library already holds is drawn without it.
 */
function readStopped(read: { isError: boolean; fetchStatus: string }): boolean {
  return read.isError || read.fetchStatus === "paused";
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
  const missing = enabled && meetings === undefined;
  const stopped = readStopped(query);
  return {
    meetings,
    byId,
    settled: !missing || stopped,
    failed: missing && stopped,
    refetch: () => void query.refetch(),
  };
}

/** The meetings a search of all of Resources finds, as `minutesFound`. */
export function useMinutesFound(
  docs: readonly ResourceDocumentRow[],
  query: string,
  now: Date,
): PostedMinutesRow[] {
  const enabled = docs.some(isMinutesDocument);
  const { byId } = useMinutesMeetings({ enabled });
  const { colourOf } = useEventTypeColours({ enabled });
  return useMemo(
    () => minutesFound(docs, byId, { colourOf, now, query }),
    [docs, byId, colourOf, now, query],
  );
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
 * posted minutes on their meeting's page, a draft where it is written, and
 * minutes whose meeting is gone on `/meetings/<id>`. Copy link gives `/meetings/<id>`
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

/** The one thing a meeting's ticket offers: finishing its draft, or a start. */
export type MeetingTake = {
  word: string;
  label: string;
  track: string;
  unmet: null;
  pending: boolean;
  onPress: () => void;
};

/**
 * What a meeting's ticket offers: its writer finishes a draft, and one with
 * no minutes gets Write where they can be started (`writing`).
 */
export function meetingTake(
  row: MinutesListRow,
  {
    finish,
    writing,
  }: {
    finish: (meetingId: string) => void;
    writing?: MeetingWriting;
  },
): MeetingTake | null {
  if (row.kind === "draft" && row.mine) {
    return {
      word: MINUTES_LIST_WORDS.finish,
      label: MINUTES_LIST_WORDS.finishLabel(row.named),
      track: "Finish minutes",
      unmet: null,
      pending: false,
      onPress: () => finish(row.meetingId),
    };
  }
  if (row.kind === "to-write" && writing) {
    return {
      word: MINUTES_LIST_WORDS.write,
      label: MINUTES_LIST_WORDS.writeLabel(row.named),
      track: "Write minutes",
      unmet: null,
      pending: writing.key === row.key,
      onPress: () => writing.start(row),
    };
  }
  return null;
}

/** Starts a meeting's minutes, on the page that lists those with none. */
export type MeetingWriting = {
  /** The row whose minutes are being started. */
  key: string | null;
  start: (row: Extract<MinutesListRow, { kind: "to-write" }>) => void;
};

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
  const colours = useEventTypeColours({ enabled });
  const { colourOf } = colours;
  const list = useMemo(
    () =>
      place && enabled
        ? minutesList({
            place,
            meetings,
            toWrite: records ? (toWrite ?? []) : [],
            viewerId,
            nameFor,
            colourOf,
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
      colourOf,
      now,
      filter,
      query,
    ],
  );
  const activityFailed = records && !activity.data && readStopped(activity);
  const activityWaits = enabled && records && !activity.data;
  return {
    list,
    reads:
      minutes.failed || activityFailed
        ? "failed"
        : minutes.settled && colours.settled && !activityWaits
          ? "read"
          : "waiting",
    reread: () => {
      minutes.refetch();
      if (records) void activity.refetch();
    },
  };
}

/** The last meeting: a row that opens its minutes, whoever wrote them. */
export type LastMeetingRow = Exclude<MinutesListRow, { kind: "to-write" }>;

/**
 * The last meeting's ticket: the newest minutes in the whole library, or
 * while none are posted the newest draft.
 */
export function lastMeeting({
  index,
  meetings,
  viewerId,
  nameFor,
  colourOf,
  now,
}: {
  index: ResourcesIndex | null;
} & Pick<
  MinutesListInput,
  "meetings" | "viewerId" | "nameFor" | "colourOf" | "now"
>): LastMeetingRow | null {
  const words: MinutesWords = { colourOf, now, query: "" };
  const last = newestMinutes(index);
  if (last) {
    const meeting = meetings?.find(({ id }) => id === last.meeting_id);
    return postedMinutes(last, meeting, words).row;
  }
  return (
    (meetings ?? [])
      .filter((meeting) => meeting.status === "draft")
      .map((meeting) => draftMinutes(meeting, { viewerId, nameFor }, words).row)
      .sort(byNewest)[0] ?? null
  );
}

/**
 * The last meeting for Resources' top. `waiting` holds until its colour is
 * known. Nothing is read for a library with no minutes and no folder for
 * them, except for someone who writes minutes: their drafts are in neither.
 */
export function useLastMeeting(
  index: ResourcesIndex | null,
  now: Date,
  {
    still = false,
    writes = false,
  }: {
    /** The index is the kept names: there is a meeting, and it is to come. */
    still?: boolean;
    /** The member may start minutes, so a draft of theirs may be the last. */
    writes?: boolean;
  } = {},
): {
  row: LastMeetingRow | null;
  /** The meetings couldn't be read, so none showing doesn't mean none. */
  failed: boolean;
  reread: () => void;
  /** The page they are all on, or null when this member has none. */
  all: ResourcesPlace | null;
  waiting: boolean;
} {
  const all = useMemo(() => (index ? minutesRootPlace(index) : null), [index]);
  const enabled = useMemo(
    () => writes || !!all || !!newestMinutes(index),
    [writes, all, index],
  );
  const { meetings, settled, failed, refetch } = useMinutesMeetings({
    enabled,
  });
  const colours = useEventTypeColours({ enabled });
  const { colourOf } = colours;
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const row = useMemo(
    () =>
      enabled && !still
        ? lastMeeting({ index, meetings, viewerId, nameFor, colourOf, now })
        : null,
    [enabled, still, index, meetings, viewerId, nameFor, colourOf, now],
  );
  return {
    row,
    all,
    failed: failed && !row,
    reread: refetch,
    waiting: enabled && (still || !(settled && colours.settled)),
  };
}

/**
 * The last meeting, and the place it holds while it is out. How tall its
 * ticket is depends on what was said at it, so a device keeps that height
 * (`tell`) and what is under the ticket never moves. `place` is null where
 * nothing was kept: then nothing stands under it until it is here, or until
 * it is clear it won't be for now (`stuck`), when it takes a plain one.
 */
export function useLastMeetingPlace(
  last: ReturnType<typeof useLastMeeting>,
  keep: (height: number) => void,
  /** The read failed, or waits for a connection (`useStillList`). */
  stuck: boolean,
): ReturnType<typeof useLastMeeting> & {
  place: number | null;
  /** Nothing can stand under it yet: the page waits whole. */
  holds: boolean;
  /** There is a meeting on the page, or its place. */
  shown: boolean;
  /** Its ticket's own height, once it is here; 0 with none. */
  tell: (height: number) => void;
} {
  const place = useKeptShell()?.lastMeeting ?? null;
  // Told anew on each visit, so a height that never changes doesn't age out.
  const told = useRef<number | null>(null);
  const tell = useCallback(
    (height: number) => {
      if (told.current === height) return;
      told.current = height;
      keep(height);
    },
    [keep],
  );
  const none = !last.waiting && !last.row && !last.failed;
  useEffect(() => {
    if (none) tell(0);
  }, [none, tell]);
  return {
    ...last,
    place,
    holds: last.waiting && place === null && !stuck,
    shown: last.waiting ? place !== 0 : !!last.row,
    tell,
  };
}

/**
 * A folder's name from what this device kept, for the page a press on its
 * kept row opens before the library is here.
 */
export function useStillPlaceName(
  folder: string | null | undefined,
): string | undefined {
  const kept = useKeptShell()?.documents;
  return useMemo(() => {
    if (!folder || !kept) return undefined;
    const { folders, documents } = stillDocuments(kept);
    const place = buildResourceIndex(folders, documents).byKey.get(folder);
    return place && minutesPlaceName(place);
  }, [folder, kept]);
}

/**
 * All | Chapter | Exec | Committees, as the header's Filter row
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

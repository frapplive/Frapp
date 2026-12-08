"use client";

import { useState } from "react";
import {
  can,
  meetingDayLabel,
  notesSaveStatusLine,
  type EventAttendanceFields,
} from "@repo/validation";
import type { EventPage } from "./event-page";
import { useMeetingsOn } from "./chapter-gates";
import { useEventInvitees } from "./use-event-invitees";
import { useEvent } from "./use-events";
import {
  useMeetingNotes,
  useMeetings,
  useSaveMeetingNotes,
} from "./use-meetings";
import { useMemberDisplayNames } from "./use-members";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * Taking a meeting down while it is on, on the phone (cutover 3B8, #7282;
 * R7Phones 5 and 6): the Minutes bar at the foot of a meeting's page, with
 * Write and Record, and the recording screen's own words and its timed
 * notes. The recorder's rules are `lib/minutes/recorder` (the phone's own);
 * what is here is what any screen of it says.
 */
export const MINUTES_BAR_WORDS = {
  title: "Minutes",
  nobodyYet: "Nobody yet",
  you: "You're writing them",
  writing: (name: string) => `${name} is writing them`,
  write: "Write",
  record: "Record",
} as const;

export const RECORDING_SCREEN_WORDS = {
  title: "Recording",
  recording: "Recording",
  paused: "Paused",
  /** "Shown as being recorded to all 50 invited" (R7Phones 6). */
  shownTo: (count: number) =>
    count === 1
      ? "Shown as being recorded to the 1 invited"
      : `Shown as being recorded to all ${count} invited`,
  notes: "Your notes",
  addNote: "Add a note",
  addNoteLabel: "Add a note to the recording",
  pause: "Pause",
  resume: "Resume",
  finish: "Finish",
  record: "Record",
  noteFailed: "Couldn't save that note. Try again.",
  /** No recorder here for this member: minutes they can't edit, or a build without one. */
  cantRecord: "This meeting can't be recorded from here.",
} as const;

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The Minutes bar on a meeting's page (R7Phones 5): shown while the
 * meeting is on, the chapter keeps minutes, nobody has posted them, and
 * the viewer may record minutes (`meetings:record`, as starting them any
 * way takes). It says who is writing them, if anyone. `null` when it
 * doesn't show, or the page hasn't loaded.
 */
export function useMinutesBar(page: Ready | null): {
  line: string;
  /**
   * The draft to open, when there is one this viewer may write in; Write
   * and Record start new minutes otherwise.
   */
  draftId: string | null;
} | null {
  const meetingsOn = useMeetingsOn();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const mayRecord = can("meetings:record", permissions);
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const live = page?.phase === "live";
  const meetings = useMeetings({
    eventId: page?.event.id,
    enabled: live && meetingsOn && mayRecord,
  });
  if (!page || !live || !meetingsOn || !mayRecord) return null;
  const rows = (meetings.data ?? []) as {
    id: string;
    event_id: string | null;
    status: "draft" | "posted";
    created_by: string | null;
    can_edit?: boolean;
  }[];
  const own = rows.filter((row) => row.event_id === page.event.id);
  if (own.some((row) => row.status === "posted")) return null;
  const draft = own.find((row) => row.status === "draft") ?? null;
  let line: string = MINUTES_BAR_WORDS.nobodyYet;
  if (draft?.created_by && draft.created_by === viewerId) {
    line = MINUTES_BAR_WORDS.you;
  } else if (draft?.created_by) {
    const name = nameFor(draft.created_by);
    line = name ? MINUTES_BAR_WORDS.writing(name) : MINUTES_BAR_WORDS.nobodyYet;
  }
  return { line, draftId: draft?.can_edit ? draft.id : null };
}

/** One note taken while recording: when, and what. */
export interface TimedNote {
  time: string;
  text: string;
}

/**
 * How a note taken while recording is kept (#7282): one line of the
 * note-taker's own notes, its time first ("7:02 PM Kitchen crews vote: 31
 * to 5"), so whoever drafts the minutes reads it with no other change.
 */
export function timedNoteLine(text: string, at: Date): string {
  const time = at
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(/\u202f/g, " ");
  return `${time} ${text.replace(/\s+/g, " ").trim()}`;
}

/** A line that starts with a clock time: "7:02 PM …", "19:02 …". */
const TIMED_LINE = /^(\d{1,2}[:.]\d{2}(?:\s?[AaPp]\.?\s?[Mm]\.?)?)\s+(\S.*)$/;

/** The notes' timed lines, in order; any other line is left out. */
export function timedNotesOf(notes: string | null | undefined): TimedNote[] {
  if (!notes) return [];
  return notes.split("\n").flatMap((line) => {
    const match = TIMED_LINE.exec(line.trim());
    return match ? [{ time: match[1]!, text: match[2]! }] : [];
  });
}

/** The notes with one more line at the end. */
export function withTimedNote(
  notes: string | null | undefined,
  line: string,
): string {
  const before = (notes ?? "").replace(/\s+$/u, "");
  return before ? `${before}\n${line}` : line;
}

/**
 * The recording screen's own lines (R7Phones 6): "Chapter · Sunday,
 * November 29", who is shown the recording mark, and the viewer's timed
 * notes with Add a note. `eventId` is the meeting's event.
 */
export function useRecordingScreen(meetingId: string, eventId: string | null) {
  const eventRead = useEvent(eventId ?? "");
  const event = eventId ? eventRead.data : undefined;
  const invitees = useEventInvitees(
    (event ?? {}) as unknown as EventAttendanceFields,
  );
  const notesRead = useMeetingNotes(meetingId);
  const save = useSaveMeetingNotes();
  const [failed, setFailed] = useState(false);
  const notes = (notesRead.data as { notes?: string | null } | null)?.notes;

  return {
    subject: event
      ? [event.name, meetingDayLabel(event.start_time) || null]
          .filter((part): part is string => !!part)
          .join(" · ")
      : null,
    shownTo:
      event && invitees ? RECORDING_SCREEN_WORDS.shownTo(invitees.length) : null,
    notes: timedNotesOf(notes),
    /** The viewer can take notes here (`null` notes means they can't). */
    canNote: notesRead.data !== null && notesRead.data !== undefined,
    status: failed
      ? RECORDING_SCREEN_WORDS.noteFailed
      : notesSaveStatusLine(
          save.isPending ? "saving" : save.isSuccess ? "saved" : "idle",
        ),
    /** Adds a note at the time it was typed; false when it wasn't taken. */
    add: (text: string, at: Date = new Date()): boolean => {
      if (!text.trim()) return false;
      setFailed(false);
      save.mutate(
        { id: meetingId, notes: withTimedNote(notes, timedNoteLine(text, at)) },
        { onError: () => setFailed(true) },
      );
      return true;
    },
  };
}

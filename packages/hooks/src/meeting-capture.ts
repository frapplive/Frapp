"use client";

import { useEffect, useRef, useState } from "react";
import {
  can,
  MEETING_RECORDER_COPY,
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
  you: "You're writing them",
  writing: (name: string) => `${name} is writing them`,
  /** The one way in, before there are minutes: it asks how (Paul, 2026-12-15). */
  start: "Start minutes",
  /** The same button on the viewer's own draft. */
  open: "Minutes",
  record: "Record",
  writeByHand: "Write by hand",
} as const;

export const RECORDING_SCREEN_WORDS = {
  title: MEETING_RECORDER_COPY.recording,
  recording: MEETING_RECORDER_COPY.recording,
  paused: MEETING_RECORDER_COPY.paused,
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
  /** The meeting page's recorder, paused: stop and send it (Paul, 2026-12-15). */
  save: "Save",
  /** The meeting page's header while the recording goes up. */
  sending: (percent: number) => `Sending ${percent}%`,
  /** After Finish: back to the meeting, while the steps carry on (#7947). */
  done: "Done",
  /** The round cross beside Done while the recording is sent. */
  stopSending: "Stop sending",
  record: MEETING_RECORDER_COPY.record,
  /** The note that didn't save is said back, so nothing typed is lost. */
  noteFailed: (text: string) => `Couldn't save "${text}". Add it again.`,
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
  /** Who is writing them; null while nobody is (no "Nobody yet": Paul, 2026-12-15). */
  line: string | null;
  /**
   * The viewer's own draft on this meeting, to open; Write and Record start
   * new minutes otherwise. `GET /v1/meetings` lists only drafts the viewer
   * started, and carries no `can_edit`.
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
  }[];
  const own = rows.filter((row) => row.event_id === page.event.id);
  if (own.some((row) => row.status === "posted")) return null;
  const draft = own.find((row) => row.status === "draft") ?? null;
  let line: string | null = null;
  if (draft?.created_by && draft.created_by === viewerId) {
    line = MINUTES_BAR_WORDS.you;
  } else if (draft?.created_by) {
    const name = nameFor(draft.created_by);
    line = name ? MINUTES_BAR_WORDS.writing(name) : null;
  }
  return {
    line,
    draftId: draft && viewerId && draft.created_by === viewerId ? draft.id : null,
  };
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
  // One spelling whatever the phone's language, so `timedNotesOf` always
  // reads it back ("오후 7:02" would not match), as the app's words are English.
  const time = at
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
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
/** A note added here and not yet on the server. */
type WaitingNote = { meetingId: string; line: string; text: string };
/** A save's own answer, and the notes read's stamp when it came. */
type SavedNotes = { meetingId: string; notes: string; at: number };

/**
 * The newest notes text known for a meeting: a save's own answer until the
 * notes read moves on from what it was when that answer came. The answer
 * lands before the next render does, so a note added in that gap is still
 * built on it.
 */
function newestNotes(
  meetingId: string,
  read: string | undefined,
  readAt: number,
  saved: SavedNotes | null,
): string | undefined {
  return saved && saved.meetingId === meetingId && saved.at === readAt
    ? saved.notes
    : read;
}

export function useRecordingScreen(meetingId: string, eventId: string | null) {
  const eventRead = useEvent(eventId ?? "");
  const event = eventId ? eventRead.data : undefined;
  const invitees = useEventInvitees(
    (event ?? {}) as unknown as EventAttendanceFields,
  );
  const notesRead = useMeetingNotes(meetingId);
  const save = useSaveMeetingNotes();
  // The caller's own notes, at `mine.notes` (`MeetingNotesDto`). Read through
  // the SDK's type, never a cast: a cast to a made-up shape read nothing here,
  // so a saved note left the list and the next one was sent without it
  // (#8045).
  const read = notesRead.data?.mine.notes;
  const readAt = notesRead.dataUpdatedAt;
  // Notes added but not yet saved are shown at once. Every save sends the
  // whole text, so they go one save at a time, each built on the newest text
  // known, and a save that fails takes only its own notes off the list:
  // the ones typed after it still go, without it.
  const [waiting, setWaiting] = useState<WaitingNote[]>([]);
  const [saved, setSaved] = useState<SavedNotes | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  // What the save loop reads between renders.
  const now = useRef({
    meetingId,
    read,
    readAt,
    waiting: [] as WaitingNote[],
    saved: null as SavedNotes | null,
    saving: false,
  });
  useEffect(() => {
    now.current.meetingId = meetingId;
    now.current.read = read;
    now.current.readAt = readAt;
  }, [meetingId, read, readAt]);

  const send = async () => {
    const state = now.current;
    if (state.saving) return;
    state.saving = true;
    try {
      while (state.waiting.length > 0) {
        const id = state.waiting[0]!.meetingId;
        const batch = state.waiting.filter((note) => note.meetingId === id);
        let landed: string | null = null;
        // A note for a meeting this screen has left has no text to be built
        // on, so it is said back rather than sent over that meeting's notes.
        if (state.meetingId === id) {
          const text = batch.reduce(
            (notes, note) => withTimedNote(notes, note.line),
            newestNotes(id, state.read, state.readAt, state.saved) ?? "",
          );
          try {
            const answer = await save.mutateAsync({ id, notes: text });
            landed = answer?.mine.notes ?? text;
          } catch {
            landed = null;
          }
        }
        state.waiting = state.waiting.filter((note) => !batch.includes(note));
        setWaiting(state.waiting);
        if (landed === null) {
          setFailed((lines) => [...lines, ...batch.map((note) => note.text)]);
        } else {
          state.saved = { meetingId: id, notes: landed, at: state.readAt };
          setSaved(state.saved);
        }
      }
    } finally {
      state.saving = false;
    }
  };

  const notes = waiting
    .filter((note) => note.meetingId === meetingId)
    .reduce<string | undefined>(
      (text, note) => withTimedNote(text, note.line),
      newestNotes(meetingId, read, readAt, saved),
    );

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
    status:
      failed.length > 0
        ? failed.map(RECORDING_SCREEN_WORDS.noteFailed).join(" ")
        : notesSaveStatusLine(
            save.isPending ? "saving" : save.isSuccess ? "saved" : "idle",
          ),
    /** Adds a note at the time it was typed; false when it wasn't taken. */
    add: (text: string, at: Date = new Date()): boolean => {
      const clean = text.replace(/\s+/g, " ").trim();
      if (!clean) return false;
      // Every save sends the whole text, so one built before the saved notes
      // are read would replace them with this line alone.
      if (!notesRead.data) return false;
      // Adding a note that didn't save again answers its line.
      setFailed((lines) => lines.filter((line) => line !== clean));
      now.current.waiting = [
        ...now.current.waiting,
        { meetingId, line: timedNoteLine(clean, at), text: clean },
      ];
      setWaiting(now.current.waiting);
      void send();
      return true;
    },
  };
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  can,
  MEETING_RECORDER_COPY,
  meetingDayLabel,
  type EventAttendanceFields,
} from "@repo/validation";
import type { EventPage } from "./event-page";
import { useMeetingsOn } from "./chapter-gates";
import { canTryAgain } from "./error-copy";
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
  /** The note box's arrow. */
  saveNote: "Save note",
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
  /** Under a note the server doesn't hold yet after a save failed. */
  noteNotSaved: "Not saved",
  /** The round arrow on that note; it is also tried again by itself. */
  retryNote: "Try again",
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
  /** `null` for lines written before any timed note. */
  time: string | null;
  text: string;
}

/**
 * A row of the recorder's notes list. `waiting` until the server holds it;
 * `failed` when its save didn't land, while it waits to be tried again;
 * `refused` when the server said no, which trying again would not change.
 */
export interface NoteRow extends TimedNote {
  state: "saved" | "waiting" | "failed" | "refused";
}

/** How often a note whose save failed is tried again by itself. */
export const NOTE_RETRY_MS = 10_000;

/**
 * How a note taken while recording is kept (#7282): one line of the
 * note-taker's own notes, its time first ("7:02 PM Kitchen crews vote: 31
 * to 5"), so whoever drafts the minutes reads it with no other change.
 */
export function timedNoteLine(text: string, at: Date): string {
  // One spelling whatever the phone's language, so `noteRowsOf` always
  // reads it back ("오후 7:02" would not match), as the app's words are English.
  const time = at
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\u202f/g, " ");
  return `${time} ${noteText(text)}`;
}

/**
 * A note as it is kept: each line tidied, blank ones dropped. Its own line
 * breaks stay, so a dictated note reads as it was said.
 */
export function noteText(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** A line that starts with a clock time: "7:02 PM …", "19:02 …". */
const TIMED_LINE = /^(\d{1,2}[:.]\d{2}(?:\s?[AaPp]\.?\s?[Mm]\.?)?)\s+(\S.*)$/;

/**
 * The notes as rows, in order, every line of them: a timed line starts a
 * note, and the lines after it are the rest of that note. Lines before the
 * first time (notes written by hand elsewhere) are one row with no time.
 */
export function noteRowsOf(notes: string | null | undefined): TimedNote[] {
  const rows: TimedNote[] = [];
  for (const raw of (notes ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const match = TIMED_LINE.exec(line);
    const last = rows[rows.length - 1];
    if (match) rows.push({ time: match[1]!, text: match[2]! });
    else if (last) last.text = `${last.text}\n${line}`;
    else rows.push({ time: null, text: line });
  }
  return rows;
}

/** The notes with one more line at the end. */
export function withTimedNote(
  notes: string | null | undefined,
  line: string,
): string {
  const before = (notes ?? "").replace(/\s+$/u, "");
  return before ? `${before}\n${line}` : line;
}

/** A note added here that the server doesn't hold yet. */
type WaitingNote = {
  meetingId: string;
  line: string;
  /** How its last save ended, if it has had one. */
  failed: "failed" | "refused" | null;
};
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
  read: string | null | undefined,
  readAt: number,
  saved: SavedNotes | null,
): string | null | undefined {
  return saved && saved.meetingId === meetingId && saved.at === readAt
    ? saved.notes
    : read;
}

/** Whether the notes already hold this note, whole, on its own lines. */
function holdsNote(notes: string, line: string): boolean {
  return `\n${notes}\n`.includes(`\n${line}\n`);
}

/**
 * The recording screen's own lines (R7Phones 6): "Chapter · Sunday,
 * November 29", who is shown the recording mark, and the viewer's notes
 * with the box that adds one. `eventId` is the meeting's event.
 */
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
  // A note is on the list from the moment it is added, and stays there. Every
  // save sends the whole text, so notes go one save at a time, each built on
  // the newest text known. A save that fails leaves its notes on the list,
  // marked, with their own times; they go again with the next note, on Try
  // again, and by themselves every `NOTE_RETRY_MS`, unless the server
  // refused them (`canTryAgain`), which asking again would not change.
  const [waiting, setWaiting] = useState<WaitingNote[]>([]);
  const [saved, setSaved] = useState<SavedNotes | null>(null);
  // The note box's words, kept here so they outlive the box (a tab away and
  // back on the meeting's page).
  const [draft, setDraft] = useState("");
  // What the save loop reads between renders.
  const now = useRef({
    meetingId,
    read,
    readAt,
    waiting: [] as WaitingNote[],
    saved: null as SavedNotes | null,
    saving: false,
    draft: "",
  });
  const tools = useRef({ save: save.mutateAsync, reread: notesRead.refetch });
  useEffect(() => {
    now.current.meetingId = meetingId;
    now.current.read = read;
    now.current.readAt = readAt;
    tools.current = { save: save.mutateAsync, reread: notesRead.refetch };
  }, [meetingId, read, readAt, save.mutateAsync, notesRead.refetch]);

  const send = useCallback(async () => {
    const state = now.current;
    if (state.saving) return;
    state.saving = true;
    const settle = (batch: WaitingNote[], ended: "landed" | "failed" | "refused") => {
      state.waiting =
        ended === "landed"
          ? state.waiting.filter((note) => !batch.includes(note))
          : state.waiting.map((note) =>
              batch.includes(note) ? { ...note, failed: ended } : note,
            );
      setWaiting(state.waiting);
    };
    try {
      // Only this meeting's notes: one for a meeting this screen has left
      // has no text here to be built on, and goes when the screen is back.
      for (;;) {
        const id = state.meetingId;
        let batch = state.waiting.filter((note) => note.meetingId === id);
        if (batch.length === 0) return;
        let base = newestNotes(id, state.read, state.readAt, state.saved);
        try {
          if (batch.some((note) => note.failed)) {
            // A save that failed here may still have landed there (a lost
            // answer), so the notes are read again first and a note they
            // already hold is not written twice.
            const fresh = await tools.current.reread();
            if (state.meetingId !== id) continue;
            if (!fresh.data || fresh.isError) throw fresh.error;
            base = fresh.data.mine.notes;
            state.read = base;
            state.readAt = fresh.dataUpdatedAt;
            const held = batch.filter((note) => holdsNote(base ?? "", note.line));
            if (held.length > 0) {
              settle(held, "landed");
              batch = batch.filter((note) => !held.includes(note));
              if (batch.length === 0) continue;
            }
          }
          const text = batch.reduce(
            (notes, note) => withTimedNote(notes, note.line),
            base ?? "",
          );
          const answer = await tools.current.save({ id, notes: text });
          state.saved = {
            meetingId: id,
            notes: answer?.mine.notes ?? text,
            at: state.readAt,
          };
          setSaved(state.saved);
          settle(batch, "landed");
        } catch (error) {
          settle(batch, canTryAgain(error) ? "failed" : "refused");
          return;
        }
      }
    } finally {
      state.saving = false;
    }
  }, []);

  const here = waiting.filter((note) => note.meetingId === meetingId);
  const stuck = here.some((note) => note.failed === "failed");
  useEffect(() => {
    if (!stuck) return;
    const timer = setInterval(() => void send(), NOTE_RETRY_MS);
    return () => clearInterval(timer);
  }, [stuck, send]);

  const held = newestNotes(meetingId, read, readAt, saved);
  const rows: NoteRow[] = [
    ...noteRowsOf(held).map((row): NoteRow => ({ ...row, state: "saved" })),
    ...here
      // A note the notes already hold (its save landed and the answer was
      // lost) is on the list once, as saved, while its own row waits to be
      // settled.
      .filter((note) => !holdsNote(held ?? "", note.line))
      .flatMap((note) =>
        noteRowsOf(note.line).map(
          (row): NoteRow => ({
            ...row,
            state: note.failed ?? "waiting",
          }),
        ),
      ),
  ];

  return {
    subject: event
      ? [event.name, meetingDayLabel(event.start_time) || null]
          .filter((part): part is string => !!part)
          .join(" · ")
      : null,
    shownTo:
      event && invitees ? RECORDING_SCREEN_WORDS.shownTo(invitees.length) : null,
    notes: rows,
    /** The viewer can take notes here (`null` notes means they can't). */
    canNote: notesRead.data !== null && notesRead.data !== undefined,
    /** The note box's words, and typing into it. */
    draft,
    write: (text: string) => {
      now.current.draft = text;
      setDraft(text);
    },
    /**
     * Adds the box's words as a note at the time given, and empties the
     * box; false when there was nothing to take.
     */
    add: (at: Date = new Date()): boolean => {
      const state = now.current;
      const text = noteText(state.draft);
      if (!text) return false;
      // Every save sends the whole text, so one built before the saved notes
      // are read would replace them with this line alone.
      if (!notesRead.data) return false;
      state.waiting = [
        ...state.waiting,
        { meetingId, line: timedNoteLine(text, at), failed: null },
      ];
      setWaiting(state.waiting);
      state.draft = "";
      setDraft("");
      void send();
      return true;
    },
    /** Tries the notes that didn't save again, now. */
    retry: () => void send(),
  };
}

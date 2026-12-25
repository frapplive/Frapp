"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { responseStatusOf, statusOf } from "@repo/api-sdk";
import {
  can,
  MEETING_RECORDER_COPY,
  MINUTES_NOT_YET_COPY,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import type { EventPage } from "./event-page";
import { useChatOnly, useMeetingsOn } from "./chapter-gates";
import { canTryAgain, errorCopy } from "./error-copy";
import {
  useMeetingNotes,
  useMeetings,
  useSaveMeetingNotes,
} from "./use-meetings";
import { useMemberDisplayNames } from "./use-members";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * Taking a meeting down while it is on (cutover 3B8, #7282; R7Phones 5 and
 * 6; the web's since #8011): the one Start minutes button and its ways, the
 * recorder's own words and its timed notes. The recorder's rules are
 * `recorder-page.ts` and what it reads; what is here is what any screen of
 * it says. `RECORDING_SCREEN_WORDS` keeps its
 * name from the full Recording screen these words were first drawn on,
 * which the page's own bar replaced (#8045).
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
  /** Under Record: the recorder bar's pencil takes notes as it records (Paul, 2026-12-15). */
  recordDetail: "Add your own notes",
  /** The one-page editor, no recording (was "Write by hand"; Paul, 2026-12-15). */
  ownNotes: MINUTES_NOT_YET_COPY.byHand,
  /** A transcript a video call exported, drafted from (#8045 step 5). */
  uploadTranscript: MINUTES_NOT_YET_COPY.uploadTranscript,
} as const;

export const RECORDING_SCREEN_WORDS = {
  recording: MEETING_RECORDER_COPY.recording,
  paused: MEETING_RECORDER_COPY.paused,
  notes: "Your notes",
  addNote: "Add a note",
  addNoteLabel: "Add a note to the recording",
  /** The note box's arrow. */
  saveNote: "Save note",
  pause: "Pause",
  resume: "Resume",
  /** Stops a recording that is on its way to the server. */
  stopSending: "Stop sending",
  record: MEETING_RECORDER_COPY.record,
  /** Under a note the server doesn't hold yet after a save failed. */
  noteNotSaved: "Not saved",
  /** The round arrow on that note; it is also tried again by itself. */
  retryNote: "Try again",
  /** A refused note's menu: its words back, and the row off the list. */
  copyNote: "Copy",
  noteCopied: "Copied",
  removeNote: "Remove",
  /** Said to a screen reader when a note's save didn't land. */
  noteNotSavedSaid: (text: string) => `Not saved: ${text}`,
  /** No recorder here for this member: minutes they can't edit, or a build without one. */
  cantRecord: "This meeting can't be recorded from here.",
  /**
   * The recorder's bar at the foot of the meeting's page (#8045). Paused,
   * its pill stops the recording and sends it.
   */
  endMeeting: "End meeting",
  /** End meeting asks nothing: this toast's Undo takes it back (#8045). */
  meetingEnded: "Meeting ended",
  /**
   * With a screen reader on, End meeting asks this first instead: five
   * seconds is too short to reach an Undo with VoiceOver or TalkBack.
   */
  endTitle: "End meeting?",
  undo: TOAST_UNDO_WORD,
  /** The microphone came back after a call or another app took it. */
  recordingAgain: "Recording again",
  /** The recording's mark in the shell, to a screen reader: where it leads. */
  markHint: "Opens the meeting this recording is for.",
  /**
   * Another app holds the microphone (a call, dictation): nothing is being
   * recorded. The phone doesn't say which app, so neither does the bar.
   */
  micInUse: "Mic in use",
  /** The clock never moved: the microphone never opened (#7990). */
  micNotStarted: "Mic hasn't started",
  /** The phone's setting refuses the microphone; the button opens Settings. */
  micOff: "Microphone is off",
  settings: "Settings",
  /** A note saved while another tab is open, and the way to it. */
  noteSaved: "Note saved",
  viewNote: "View",
  /**
   * The recording notice on the phone, short (Paul, 2026-12-15, #8045):
   * the question, and what recording does to everyone else.
   */
  askTitle: "Record this meeting?",
  askLine: "Everyone invited sees that it is being recorded.",
  notNow: "Not now",
} as const;

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The Minutes bar on a meeting's page (R7Phones 5): shown while the
 * meeting is on, the chapter keeps minutes, nobody has posted them, and
 * the viewer may record minutes (`meetings:record`, as starting them any
 * way takes). It says who is writing them, if anyone. A study session offers
 * none until someone has started them. `null` when it doesn't show, or the
 * page hasn't loaded.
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
  /**
   * Whose minutes these are is still being read: Start minutes over a draft
   * of theirs would be refused, so the place waits (#7607).
   */
  reading: boolean;
} | null {
  const meetingsOn = useMeetingsOn();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const chatOnly = useChatOnly();
  const mayRecord = !chatOnly && can("meetings:record", permissions);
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
  if (page.studySession && own.length === 0) return null;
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
    draftId:
      draft && viewerId && draft.created_by === viewerId ? draft.id : null,
    reading: meetings.isLoading,
  };
}

/** One line of the note-taker's notes: when, if it says, and what. */
export interface TimedNote {
  /** `null` for a line with no time (written by hand elsewhere). */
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
  /** Why the server refused it, in plain words. */
  why: string | null;
  /** Names a note the server doesn't hold yet, for `remove`. */
  key: number | null;
}

/** How long before a note whose save failed is first tried again by itself. */
export const NOTE_RETRY_MS = 10_000;
/** The longest wait between tries: each failed one doubles it up to here. */
export const NOTE_RETRY_MAX_MS = 60_000;

/**
 * How a note taken while recording is kept (#7282): one line of the
 * note-taker's own notes, its time first ("7:02 PM Kitchen crews vote: 31
 * to 5"), so whoever drafts the minutes reads it with no other change.
 */
export function timedNoteLine(text: string, at: Date): string {
  // One spelling whatever the phone's language, so `noteRowsOf` always
  // reads it back ("오후 7:02" would not match), as the app's words are English.
  return `${noteClock(at)} ${noteText(text)}`;
}

/**
 * A note as it is kept: one line. The box takes Return as a new line, for
 * writing; the note's lines are joined by a space when it is saved, because
 * the drafter quotes the notes a line at a time and a line of a note that
 * began with a number would read back as a time.
 */
export function noteText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** A line that starts with a clock time: "7:02 PM …", "19:02 …". */
const TIMED_LINE = /^(\d{1,2}[:.]\d{2}(?:\s?[AaPp]\.?\s?[Mm]\.?)?)\s+(\S.*)$/;

/**
 * The notes as rows, in order, every line of them: one that starts with a
 * time under that time, and one that doesn't (written by hand elsewhere)
 * with none.
 */
export function noteRowsOf(notes: string | null | undefined): TimedNote[] {
  const rows: TimedNote[] = [];
  for (const raw of (notes ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const match = TIMED_LINE.exec(line);
    rows.push(
      match ? { time: match[1]!, text: match[2]! } : { time: null, text: line },
    );
  }
  return rows;
}

/** A clock time as the notes spell it, one way whatever the phone's language. */
function noteClock(at: Date): string {
  return at
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\u202f/g, " ");
}

/**
 * Where the microphone was taken during a recording, as a line of the notes
 * (#8045): "Not recorded 4:14 to 4:16 PM". It starts with no time, so it is
 * kept as it is (`noteRowsOf`) and whoever drafts reads why the transcript
 * skips. Both ends share one AM or PM when they can.
 */
export function gapNoteLine(from: Date, to: Date): string {
  const start = noteClock(from);
  const end = noteClock(to);
  const half = / (AM|PM)$/;
  const startHalf = half.exec(start)?.[1];
  const sameHalf = startHalf && startHalf === half.exec(end)?.[1];
  return `Not recorded ${sameHalf ? start.replace(half, "") : start} to ${end}`;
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
  key: number;
  line: string;
  /** How its last save ended; null while it waits or is being sent again. */
  failed: "failed" | "refused" | null;
  /** Why the server refused it. */
  why: string | null;
  /** The whole notes text of the last save that carried it. */
  sent: string | null;
};
/** A save's own answer, and the notes read's stamp when it came. */
type SavedNotes = { notes: string; at: number };

/**
 * One meeting's notes not yet on the server, and the box's words. Kept
 * outside the screen, so a typed note and a note still saving outlive the
 * page: back to Messages and into the meeting again, they are there
 * (#8045: "notes went missing").
 */
type NoteDesk = {
  draft: string;
  waiting: readonly WaitingNote[];
  saved: SavedNotes | null;
  /** Failed tries in a row, for how long to wait before the next. */
  tries: number;
};
const EMPTY_DESK: NoteDesk = { draft: "", waiting: [], saved: null, tries: 0 };
const desks = new Map<string, NoteDesk>();
const deskWatchers = new Set<() => void>();
/** Meetings with a save loop running. */
const sending = new Set<string>();
let noteKeys = 0;

const deskOf = (meetingId: string): NoteDesk =>
  desks.get(meetingId) ?? EMPTY_DESK;
function setDesk(deskId: string, change: Partial<NoteDesk>) {
  desks.set(deskId, { ...deskOf(deskId), ...change });
  for (const watcher of deskWatchers) watcher();
  keepDesk(deskId);
}

/**
 * Where a device keeps its note desks across a relaunch (#8045: an unsent
 * note was lost when the app closed): AsyncStorage on the phone,
 * `localStorage` in a browser, handed in once by the app
 * (`keepNoteDesksIn`).
 */
export type NoteDeskStorage = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
  removeItem: (key: string) => void | Promise<void>;
};

/** One desk per member and meeting, under the desk's own id. */
export const NOTE_DESK_KEY_PREFIX = "frapp.meeting-notes.v1:";
/** How long after the last change a desk is written down. */
export const NOTE_DESK_WRITE_MS = 300;

let deskStorage: NoteDeskStorage | null = null;
/** Desks read back from storage, or being read, this run. */
const deskReads = new Map<string, Promise<void>>();
const deskWrites = new Map<string, ReturnType<typeof setTimeout>>();

/** Keep the note desks in `storage` from here on (null: in memory only). */
export function keepNoteDesksIn(storage: NoteDeskStorage | null): void {
  deskStorage = storage;
  deskReads.clear();
}

type KeptDesk = { v: 1; draft: string; waiting: WaitingNote[] };

function keptDeskOf(raw: string | null): KeptDesk | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<KeptDesk>;
    if (value.v !== 1 || typeof value.draft !== "string") return null;
    if (!Array.isArray(value.waiting)) return null;
    const waiting = value.waiting.filter(
      (note): note is WaitingNote =>
        !!note &&
        typeof note.line === "string" &&
        (note.sent === null || typeof note.sent === "string") &&
        (note.why === null || typeof note.why === "string") &&
        (note.failed === null ||
          note.failed === "failed" ||
          note.failed === "refused"),
    );
    return { v: 1, draft: value.draft, waiting };
  } catch {
    return null;
  }
}

/**
 * Reads a desk back once a run, before anything writes it, and puts it in
 * front of whatever was added meanwhile. Each note read back gets a key of
 * this run, so it never shares one with a note added since.
 */
function readDesk(deskId: string): Promise<void> {
  const storage = deskStorage;
  if (!storage) return Promise.resolve();
  const known = deskReads.get(deskId);
  if (known) return known;
  const read = (async () => {
    let kept: KeptDesk | null;
    try {
      kept = keptDeskOf(await storage.getItem(NOTE_DESK_KEY_PREFIX + deskId));
    } catch {
      return;
    }
    if (!kept || (kept.waiting.length === 0 && !kept.draft)) return;
    const now = deskOf(deskId);
    setDesk(deskId, {
      draft: now.draft || kept.draft,
      waiting: [
        ...kept.waiting.map((note) => {
          noteKeys += 1;
          return { ...note, key: noteKeys };
        }),
        ...now.waiting,
      ],
    });
  })();
  deskReads.set(deskId, read);
  return read;
}

/** Writes a desk down shortly after its last change; an empty one goes. */
function keepDesk(deskId: string): void {
  if (!deskStorage) return;
  clearTimeout(deskWrites.get(deskId));
  deskWrites.set(
    deskId,
    setTimeout(() => {
      deskWrites.delete(deskId);
      void writeDesk(deskId);
    }, NOTE_DESK_WRITE_MS),
  );
}

async function writeDesk(deskId: string): Promise<void> {
  const storage = deskStorage;
  if (!storage) return;
  // What was kept before is in the desk first, so it is never written over.
  await readDesk(deskId);
  const { draft, waiting } = deskOf(deskId);
  const key = NOTE_DESK_KEY_PREFIX + deskId;
  try {
    if (!draft.trim() && waiting.length === 0) await storage.removeItem(key);
    else {
      const kept: KeptDesk = { v: 1, draft, waiting: [...waiting] };
      await storage.setItem(key, JSON.stringify(kept));
    }
  } catch {
    // The notes are still in memory, and the next change tries again.
  }
}

/**
 * The desk a member's notes on a meeting wait on. `userId` is `users.id`
 * (`useViewerUserId`), never the sign-in's auth uid, which is another id:
 * a line queued under one is never read under the other.
 */
function noteDeskId(userId: string, meetingId: string): string {
  return `${userId} ${meetingId}`;
}

/**
 * Adds a line to a member's notes on a meeting from outside its page: the
 * recorder's gap line (#8045). It waits on the desk with the notes typed
 * there and is saved by the same loop, once the meeting's page reads the
 * notes, so the line is never built on notes not yet read.
 */
export function queueMeetingNote(
  userId: string,
  meetingId: string,
  line: string,
): void {
  const deskId = noteDeskId(userId, meetingId);
  void readDesk(deskId).then(() => {
    noteKeys += 1;
    setDesk(deskId, {
      waiting: [
        ...deskOf(deskId).waiting,
        { key: noteKeys, line, failed: null, why: null, sent: null },
      ],
    });
  });
}
function watchDesks(watcher: () => void) {
  deskWatchers.add(watcher);
  return () => {
    deskWatchers.delete(watcher);
  };
}
/** Forgets every desk: between tests. */
export function clearNoteDesks() {
  desks.clear();
  sending.clear();
  deskReads.clear();
  for (const timer of deskWrites.values()) clearTimeout(timer);
  deskWrites.clear();
  for (const watcher of deskWatchers) watcher();
}

/**
 * The newest notes text known for a meeting: a save's own answer until the
 * notes read moves on from what it was when that answer came. The answer
 * lands before the next render does, so a note added in that gap is still
 * built on it.
 */
function newestNotes(
  read: string | null | undefined,
  readAt: number,
  saved: SavedNotes | null,
): string | null | undefined {
  return saved && saved.at === readAt ? saved.notes : read;
}

/**
 * Whether a note that was sent is in the notes: its save landed. The notes may
 * hold more than it sent, put with them from elsewhere (#8747), and the same
 * words can be noted twice in a minute, so its line is counted.
 */
function landedIn(
  note: WaitingNote,
  notes: string | null | undefined,
): boolean {
  if (note.sent === null) return false;
  const line = note.line.trim();
  const times = (text: string) =>
    text.split("\n").filter((each) => each.trim() === line).length;
  return times(notes ?? "") >= times(note.sent);
}

/**
 * How a note's failed save is taken. `failed` is worth asking again: no
 * answer, a 5xx (`canTryAgain`), a sign-in token that lapsed while the phone
 * slept (the phone fetches a new one by itself), or the throttler's 429,
 * which passes within the minute. Anything else the server decided, and
 * asking again would get the same answer.
 */
function noteSaveEnd(error: unknown): "failed" | "refused" {
  if (canTryAgain(error)) return "failed";
  const status = statusOf(error) ?? responseStatusOf(error);
  return status === 401 || status === 429 ? "failed" : "refused";
}

/**
 * The viewer's notes on a meeting they are recording, with the box that
 * adds one. Named for the full Recording screen it first served; the
 * meeting page's recorder bar reads it now (#8045).
 */
export function useRecordingScreen(meetingId: string) {
  const notesRead = useMeetingNotes(meetingId);
  const save = useSaveMeetingNotes();
  // The caller's own notes, at `mine.notes` (`MeetingNotesDto`). Read through
  // the SDK's type, never a cast: a cast to a made-up shape read nothing here,
  // so a saved note left the list and the next one was sent without it
  // (#8045).
  const read = notesRead.data?.mine.notes;
  const readAt = notesRead.dataUpdatedAt;
  // The notes have been read (or there are none to take): only then is a
  // save built on them, since every save sends the whole text.
  const loaded = notesRead.data !== undefined;
  // A note is on the list from the moment it is added, and stays there. Every
  // save sends the whole text, so notes go one save at a time, each built on
  // the newest text known. A save that fails leaves its notes on the list,
  // marked, with their own times; they go again with the next note, on Try
  // again, and by themselves after `NOTE_RETRY_MS`, then twice as long each
  // time up to `NOTE_RETRY_MAX_MS`. A note the server refused (`noteSaveEnd`)
  // is never sent again, and never holds up the ones after it.
  // A desk is one member's, so a second member signed in on this phone
  // never meets the first one's unsent notes.
  const deskId = noteDeskId(useViewerUserId() ?? "", meetingId);
  const desk = useSyncExternalStore(
    watchDesks,
    () => deskOf(deskId),
    () => deskOf(deskId),
  );
  // What the save loop reads between renders.
  const now = useRef({
    meetingId,
    deskId,
    read,
    readAt,
    loaded,
    save: save.mutateAsync,
    reread: notesRead.refetch,
  });
  useEffect(() => {
    now.current = {
      meetingId,
      deskId,
      read,
      readAt,
      loaded,
      save: save.mutateAsync,
      reread: notesRead.refetch,
    };
  }, [
    meetingId,
    deskId,
    read,
    readAt,
    loaded,
    save.mutateAsync,
    notesRead.refetch,
  ]);
  // What this phone kept of the desk when Frapp last closed (#8045).
  useEffect(() => {
    void readDesk(deskId);
  }, [deskId]);

  const send = useCallback(async () => {
    const id = now.current.meetingId;
    const at = now.current.deskId;
    if (sending.has(at)) return;
    sending.add(at);
    const settle = (
      keys: readonly number[],
      ended: "landed" | "failed" | "refused",
      why: string | null = null,
    ) =>
      setDesk(at, {
        waiting:
          ended === "landed"
            ? deskOf(at).waiting.filter((note) => !keys.includes(note.key))
            : deskOf(at).waiting.map((note) =>
                keys.includes(note.key)
                  ? { ...note, failed: ended, why }
                  : note,
              ),
      });
    try {
      for (;;) {
        // The screen has moved to another meeting, whose notes read this
        // loop would build on: this meeting's notes go when it is back.
        if (now.current.meetingId !== id) return;
        // A note read back after a relaunch, or the recorder's gap line,
        // waits for the notes to be read.
        if (!now.current.loaded && deskOf(at).saved === null) return;
        let batch = deskOf(at).waiting.filter(
          (note) => note.failed !== "refused",
        );
        if (batch.length === 0) return;
        let keys = batch.map((note) => note.key);
        let base = newestNotes(
          now.current.read,
          now.current.readAt,
          deskOf(at).saved,
        );
        try {
          if (batch.some((note) => note.sent !== null)) {
            // A save that failed here may still have landed there (a lost
            // answer), so the notes are read again first: a note already in
            // them is saved, and nothing is written twice.
            const fresh = await now.current.reread();
            if (now.current.meetingId !== id) return;
            if (fresh.isError) throw fresh.error ?? new Error("notes unread");
            if (!fresh.data) {
              // No notes to take here any more: the minutes were posted, or
              // the member's place in them is gone.
              settle(keys, "refused");
              return;
            }
            base = fresh.data.mine.notes;
            now.current.read = base;
            now.current.readAt = fresh.dataUpdatedAt;
            const landed = batch.filter((note) => landedIn(note, base));
            if (landed.length > 0) {
              settle(
                landed.map((note) => note.key),
                "landed",
              );
              batch = batch.filter((note) => !landed.includes(note));
              keys = batch.map((note) => note.key);
              if (batch.length === 0) continue;
            }
          }
          const text = batch.reduce(
            (notes, note) => withTimedNote(notes, note.line),
            base ?? "",
          );
          setDesk(at, {
            waiting: deskOf(at).waiting.map((note) =>
              keys.includes(note.key) ? { ...note, sent: text } : note,
            ),
          });
          const answer = await now.current.save({
            id,
            notes: text,
            builtOn: [base ?? ""],
          });
          setDesk(at, {
            saved: {
              notes: answer?.mine.notes ?? text,
              at: now.current.readAt,
            },
            tries: 0,
          });
          settle(keys, "landed");
        } catch (error) {
          const ended = noteSaveEnd(error);
          if (ended === "failed") {
            setDesk(at, { tries: deskOf(at).tries + 1 });
            settle(keys, "failed");
            return;
          }
          // Refused: these stay marked and are left out from here on, and
          // whatever was added meanwhile still goes.
          settle(
            keys,
            "refused",
            errorCopy(error, RECORDING_SCREEN_WORDS.noteNotSaved),
          );
        }
      }
    } finally {
      sending.delete(at);
    }
  }, []);

  // Anything still to send goes by itself: a note whose save failed, and
  // one left waiting behind it or by a screen that moved away.
  const owed = desk.waiting.some((note) => note.failed !== "refused");
  const { waiting, tries } = desk;
  useEffect(() => {
    if (!owed) return;
    const timer = setTimeout(
      () => void send(),
      Math.min(NOTE_RETRY_MS * 2 ** Math.max(0, tries - 1), NOTE_RETRY_MAX_MS),
    );
    return () => clearTimeout(timer);
  }, [owed, tries, waiting, loaded, send]);

  const held = newestNotes(read, readAt, desk.saved);
  const rows: NoteRow[] = [
    ...noteRowsOf(held).map((row): NoteRow => ({
      ...row,
      state: "saved",
      why: null,
      key: null,
    })),
    ...desk.waiting
      // A note whose save landed (the notes hold it) is on the list once, as saved, in the moment before its own row is settled.
      .filter((note) => !landedIn(note, held))
      .flatMap((note) =>
        noteRowsOf(note.line).map((row): NoteRow => ({
          ...row,
          state: note.failed ?? "waiting",
          why: note.why,
          key: note.key,
        })),
      ),
  ];

  return {
    notes: rows,
    /** The viewer can take notes here (`null` notes means they can't). */
    canNote: notesRead.data !== null && notesRead.data !== undefined,
    /** The note box's words, and typing into it. */
    draft: desk.draft,
    write: (text: string) => setDesk(deskId, { draft: text }),
    /**
     * Words in the box, or a note the server doesn't hold: the notes stay on
     * the page for these after the recording stops.
     */
    unsaved: desk.draft.trim().length > 0 || desk.waiting.length > 0,
    /**
     * Adds the box's words as a note at the time given, and empties the
     * box; false when there was nothing to take.
     */
    add: (at: Date = new Date()): boolean => {
      const text = noteText(deskOf(deskId).draft);
      if (!text) return false;
      // Every save sends the whole text, so one built before the saved notes
      // are read would replace them with this line alone.
      if (!notesRead.data) return false;
      noteKeys += 1;
      setDesk(deskId, {
        draft: "",
        waiting: [
          ...deskOf(deskId).waiting,
          {
            key: noteKeys,
            line: timedNoteLine(text, at),
            failed: null,
            why: null,
            sent: null,
          },
        ],
      });
      void send();
      return true;
    },
    /**
     * Tries the notes that didn't save again, now. They show as waiting
     * while it is asked, so the press is seen to have been taken.
     */
    retry: () => {
      setDesk(deskId, {
        tries: 0,
        waiting: deskOf(deskId).waiting.map((note) =>
          note.failed === "failed" ? { ...note, failed: null } : note,
        ),
      });
      void send();
    },
    /** Takes a note the server refused off the list. */
    remove: (key: number) =>
      setDesk(deskId, {
        waiting: deskOf(deskId).waiting.filter((note) => note.key !== key),
      }),
  };
}

export type RecordingScreen = ReturnType<typeof useRecordingScreen>;

/** The notes the server doesn't hold and won't without a word from someone. */
export const troubledNotes = (notes: readonly NoteRow[]): NoteRow[] =>
  notes.filter((note) => note.state === "failed" || note.state === "refused");

/** Says each note that didn't save once, to a screen reader. */
export function useNotesNotSaved(
  notes: readonly NoteRow[],
  say: (line: string) => void,
): void {
  const said = useRef(new Set<number>());
  useEffect(() => {
    for (const note of troubledNotes(notes)) {
      if (note.key === null || said.current.has(note.key)) continue;
      said.current.add(note.key);
      say(RECORDING_SCREEN_WORDS.noteNotSavedSaid(note.text));
    }
  }, [notes, say]);
}

/** One row of a recording's notes, as both apps list it. */
export interface NoteListRow {
  key: string;
  label: string;
  title: string;
  time: string | null;
  /** Not on the server yet: drawn quieter. */
  quiet: boolean;
  /** Why it isn't saved, under it. */
  meta: string | undefined;
  /** Its way to try again, for a save that didn't land. */
  retry: (() => void) | null;
  /**
   * A refused one's menu. Trying it again would only be refused again: its
   * words can be taken elsewhere, and the row cleared.
   */
  menu:
    | {
        label: string;
        icon: "copy" | "delete";
        danger?: boolean;
        onSelect: () => void;
      }[]
    | undefined;
}

/** A recording's notes as rows; `copy` is the app's own `copyText`. */
export function noteListRows(
  screen: Pick<RecordingScreen, "notes" | "retry" | "remove">,
  copy: (text: string, said: string, track: string) => unknown,
): NoteListRow[] {
  return screen.notes.map(({ key, time, text, state, why }, index) => ({
    key: key === null ? `saved-${index}` : `mine-${key}`,
    label: time ? `${time} ${text}` : text,
    title: text,
    time,
    quiet: state !== "saved",
    meta:
      state === "refused"
        ? (why ?? RECORDING_SCREEN_WORDS.noteNotSaved)
        : state === "failed"
          ? RECORDING_SCREEN_WORDS.noteNotSaved
          : undefined,
    retry: state === "failed" ? screen.retry : null,
    menu:
      state === "refused" && key !== null
        ? [
            {
              label: RECORDING_SCREEN_WORDS.copyNote,
              icon: "copy",
              onSelect: () =>
                void copy(text, RECORDING_SCREEN_WORDS.noteCopied, "Copy note"),
            },
            {
              label: RECORDING_SCREEN_WORDS.removeNote,
              icon: "delete",
              danger: true,
              onSelect: () => screen.remove(key),
            },
          ]
        : undefined,
  }));
}

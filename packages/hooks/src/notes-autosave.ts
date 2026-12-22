"use client";

import { useEffect, useRef, useState } from "react";
import {
  MEETING_NOTES_MAX_LENGTH,
  notesWithTranscript,
  type NotesSaveStatus,
} from "@repo/validation";
import { useSaveMeetingNotes } from "./use-meetings";

/** How long typing rests before a note-taker's notes are saved. */
export const NOTES_SAVE_AFTER_MS = 800;

/**
 * The box and notes written somewhere else, in one text (#8475). The box
 * holds words the server doesn't, so it stays whole and first; what was added
 * elsewhere goes under it. `from` are the texts the other writer may have
 * built on, newest first. When it built on none of them, both texts are kept
 * whole, because a repeated line can be deleted and a lost one can't be
 * brought back.
 */
export function mergeNotes(
  box: string,
  theirs: string,
  from: readonly string[],
): string {
  // Whole lines only: "Dues" didn't grow into "Dues vote" by an addition.
  const base = from.find((text) => text && theirs.startsWith(`${text}\n`));
  if (base === undefined) return notesWithTranscript(box, theirs);
  const added = theirs.slice(base.length);
  return box.trim() ? `${box.trimEnd()}${added}` : added.replace(/^\n+/, "");
}

/**
 * The caller's notes on one meeting, saved as they type
 * (`spec/behavior/meetings.md` § Several note-takers). `flush` saves now and
 * answers whether the save landed, for a draft that must read them.
 * `unsaved` is true while typing waits to be stored: each app guards
 * leaving with it (web's `beforeunload`, the kits' unsaved guards).
 *
 * The start card's box on web and phone (`useMinutesStartCard`, #7281).
 *
 * `meetingId` may be null while the minutes aren't started: the text is held
 * and nothing saves until an id arrives, and the first save goes as soon as
 * it does.
 *
 * `server` is the notes read as it stands, once the box holds its first text.
 * The same notes are written from elsewhere (the head's Upload a meeting
 * transcript, the recorder's notes, the member's other device), so the box
 * follows it: with nothing unsaved it takes the server's text, and otherwise
 * the two are put together (`mergeNotes`) and saved. A box that didn't would
 * save its older text over them at the next keystroke (#8475). Something
 * written on another device reaches it only when the notes are read again.
 */
export function useNotesAutosave(
  meetingId: string | null,
  initial: string,
  server?: string,
) {
  const save = useSaveMeetingNotes();
  const [text, setText] = useState(initial);
  /**
   * The box as last typed, for a flush called from a promise that began
   * renders ago (the start card's start lands after the keystroke that
   * asked for it): a render's `text` would be the box before that keystroke.
   */
  const latest = useRef(initial);
  const [status, setStatus] = useState<NotesSaveStatus>("idle");
  const savedText = useRef(initial);
  /** The same as `savedText`, for render: a ref can't be read there. */
  const [saved, setSaved] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** What a pending save will send, so leaving the page can send it now. */
  const pending = useRef<string | null>(null);
  /**
   * The texts sent and not yet known to have landed, oldest first. A read may
   * answer with any of them, and that is not someone else writing.
   */
  const sent = useRef<string[]>([]);
  const mutate = useRef(save.mutateAsync);
  const idRef = useRef(meetingId);
  useEffect(() => {
    mutate.current = save.mutateAsync;
    idRef.current = meetingId;
  });

  async function persist(
    value: string,
    id: string | null = idRef.current,
  ): Promise<boolean> {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!id) {
      // Held until the minutes start; the caller passes the id then.
      pending.current = value;
      return false;
    }
    pending.current = null;
    if (value === savedText.current) return true;
    setStatus("saving");
    const kept = value.trimEnd();
    sent.current = [...sent.current, kept];
    try {
      await mutate.current({ id, notes: value });
      // Saves land in the order they were sent, so the ones before it are over.
      sent.current = sent.current.slice(sent.current.indexOf(kept) + 1);
      savedText.current = value;
      setSaved(value);
      setStatus("saved");
      return true;
    } catch {
      setStatus("failed");
      return false;
    }
  }

  function change(value: string) {
    setText(value);
    latest.current = value;
    if (timer.current) clearTimeout(timer.current);
    // Over the limit, the server would refuse it: the last text within it
    // stays the one a leave sends.
    if (value.length > MEETING_NOTES_MAX_LENGTH) return;
    pending.current = value;
    timer.current = setTimeout(() => void persist(value), NOTES_SAVE_AFTER_MS);
  }

  /** Puts text in the box without saving it (a clear the server already did). */
  function reset(value: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    savedText.current = value;
    latest.current = value;
    setSaved(value);
    setText(value);
    setStatus("idle");
  }

  /** The notes read brought a text: this box's own, or someone else's. */
  function follow(theirs: string) {
    const box = latest.current;
    const saved = savedText.current.trimEnd();
    if (theirs === saved || sent.current.includes(theirs)) return;
    if (box.trimEnd() === saved || box.trim() === theirs.trim()) {
      reset(theirs);
      return;
    }
    const both = mergeNotes(box, theirs, [...sent.current].reverse().concat(saved));
    // The text a leave would send is the one without theirs.
    pending.current = null;
    savedText.current = theirs;
    setSaved(theirs);
    change(both);
    // Too long together to be saved, and "Saved" would be untrue.
    if (both.length > MEETING_NOTES_MAX_LENGTH) setStatus("failed");
  }
  const followed = useRef(follow);
  useEffect(() => {
    followed.current = follow;
  });
  useEffect(() => {
    if (server !== undefined) followed.current(server.trimEnd());
  }, [server]);

  // Leaving within the pause before a save (a link, closing the page) sends
  // what was typed rather than dropping it. The mutation runs on after this
  // component is gone.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      const value = pending.current;
      const id = idRef.current;
      if (id && value !== null && value !== savedText.current) {
        void mutate.current({ id, notes: value }).catch(() => {});
      }
    },
    [],
  );

  return {
    text,
    change,
    reset,
    status,
    unsaved: text !== saved,
    /** Save now. With `id`, the minutes just started: save to them. */
    flush: (id?: string) => persist(latest.current, id ?? idRef.current),
  };
}

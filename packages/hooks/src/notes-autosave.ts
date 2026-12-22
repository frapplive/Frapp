"use client";

import { useEffect, useRef, useState } from "react";
import {
  MEETING_NOTES_MAX_LENGTH,
  type NotesSaveStatus,
} from "@repo/validation";
import { useSaveMeetingNotes } from "./use-meetings";

/** How long typing rests before a note-taker's notes are saved. */
export const NOTES_SAVE_AFTER_MS = 800;

/** The notes as the server keeps them: no blank space at the end. */
const kept = (text: string) => text.replace(/\s+$/u, "");

/** How many of this box's own texts are remembered, to know one coming back. */
const OWN_TEXTS = 8;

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
  const added = base === undefined ? theirs : theirs.slice(base.length);
  if (!box.trim()) return added.replace(/^\n+/, "");
  if (!added) return box;
  return base === undefined ? `${kept(box)}\n\n${added}` : `${kept(box)}${added}`;
}

/**
 * The caller's notes on one meeting, saved as they type
 * (`spec/behavior/meetings.md` § Several note-takers). `flush` saves now and
 * answers whether the save landed, for a draft that must read them.
 * `unsaved` is true while typing waits to be stored: each app guards
 * leaving with it (web's `beforeunload`, the kits' unsaved guards).
 *
 * Shared by the legacy web notes box and the new tree's start card on web
 * and phone (#7281), so both save the same way.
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
 * save its older text over them at the next keystroke (#8475).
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
   * The texts this box took from the server or sent to it, oldest first. The
   * read answers with them again (each save, or a read that began before
   * one), and that is not someone else writing. Minutes already started have
   * none until the box takes their notes (`reset`): the empty box before that
   * is not a text the server held.
   */
  const own = useRef<string[]>(meetingId ? [] : [kept(initial)]);
  const mutate = useRef(save.mutateAsync);
  const idRef = useRef(meetingId);
  useEffect(() => {
    mutate.current = save.mutateAsync;
    idRef.current = meetingId;
  });

  function remember(value: string) {
    own.current = [...own.current, kept(value)].slice(-OWN_TEXTS);
  }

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
    remember(value);
    try {
      await mutate.current({ id, notes: value });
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
    remember(value);
    setSaved(value);
    setText(value);
    setStatus("idle");
  }

  /** The notes read brought a text: this box's own, or someone else's. */
  function follow(theirs: string) {
    if (own.current.includes(theirs)) return;
    // Another writer built on the last text here, or, when a save crossed
    // theirs on the way, on the one before it.
    const from = own.current.slice(-2).reverse();
    const settled = kept(latest.current) === kept(savedText.current);
    const crossed =
      settled &&
      !theirs.startsWith(kept(latest.current)) &&
      from.some((text) => text === "" || theirs.startsWith(`${text}\n`));
    if (settled && !crossed) {
      reset(theirs);
      return;
    }
    const both = mergeNotes(latest.current, theirs, from);
    remember(theirs);
    // Too long together, `change` keeps the last text a leave would send:
    // that is the one without theirs.
    pending.current = null;
    savedText.current = theirs;
    setSaved(theirs);
    change(both);
  }
  const followed = useRef(follow);
  useEffect(() => {
    followed.current = follow;
  });
  useEffect(() => {
    if (server !== undefined) followed.current(kept(server));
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

"use client";

import { useEffect, useRef, useState } from "react";
import {
  MEETING_NOTES_MAX_LENGTH,
  type NotesSaveStatus,
} from "@repo/validation";
import { useSaveMeetingNotes } from "./use-meetings";

/** How long typing rests before a note-taker's notes are saved. */
export const NOTES_SAVE_AFTER_MS = 800;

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
 */
export function useNotesAutosave(meetingId: string | null, initial: string) {
  const save = useSaveMeetingNotes();
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<NotesSaveStatus>("idle");
  const savedText = useRef(initial);
  /** The same as `savedText`, for render: a ref can't be read there. */
  const [saved, setSaved] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** What a pending save will send, so leaving the page can send it now. */
  const pending = useRef<string | null>(null);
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
    if (timer.current) clearTimeout(timer.current);
    pending.current = value;
    if (value.length > MEETING_NOTES_MAX_LENGTH) return;
    timer.current = setTimeout(() => void persist(value), NOTES_SAVE_AFTER_MS);
  }

  /** Puts text in the box without saving it (a clear the server already did). */
  function reset(value: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    savedText.current = value;
    setSaved(value);
    setText(value);
    setStatus("idle");
  }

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
    flush: (id?: string) => persist(text, id ?? idRef.current),
  };
}

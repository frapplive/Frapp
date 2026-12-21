import { useCallback, useEffect, useRef, useState } from "react";
import { useDictation, type UseDictationOptions } from "./use-dictation";

/**
 * Dictation into one text field (#5276 Ask, #5772 chat): the room the field
 * has left, and the words put in where the cursor was when the member started
 * talking, as the keyboard's own dictation does (Paul, 2026-12-21: "it's
 * going to place anything after wherever my cursor was, and that's the
 * expected behavior"). What was heard is not kept beside what was tidied:
 * words the member doesn't want, they delete. Ask's sheet and the phone chat
 * composer use this, so they can't drift.
 *
 * - `max`: the field's own limit. `cap`: a smaller limit on one go, where the
 *   field is bigger than what the cleanup takes (chat's 10,000-character
 *   message against the 1,000 a dictation can be tidied).
 * - `target`: what the words are for, such as a channel and whether a reply
 *   or edit is open. When it changes, a dictation in progress is dropped, so
 *   words heard for one draft never land in another.
 * - `noteSelection`: the field's `onSelectionChange` passes its selection
 *   here. Until it has, the cursor reads as at the end.
 */
export function useFieldDictation({
  value,
  setValue,
  max,
  cap,
  clean,
  target = null,
}: {
  value: string;
  setValue: (next: string) => void;
  max: number;
  cap?: number;
  clean: UseDictationOptions["clean"];
  target?: string | null;
}) {
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  // The field's selection as it last reported it, and the one a try started
  // from: the mic takes the focus, so the words go where the cursor was then.
  const selection = useRef<FieldSelection | null>(null);
  const insertAt = useRef<FieldSelection | null>(null);
  // With a space before the new words.
  const roomLeft = max - (value.trim() ? value.trimEnd().length + 1 : 0);
  const capBinds = cap !== undefined && cap < roomLeft;
  // Which limit the try started under, for the `full` notice's wording.
  const [fullBy, setFullBy] = useState<"field" | "cap">("field");
  const dictation = useDictation({
    clean,
    room: capBinds ? cap : roomLeft,
    onText: (text) => {
      setValue(insertDictated(valueRef.current, text, insertAt.current, max));
    },
  });

  const cancel = dictation.cancel;
  const lastTarget = useRef(target);
  useEffect(() => {
    if (lastTarget.current === target) return;
    lastTarget.current = target;
    selection.current = null;
    cancel();
  }, [target, cancel]);

  const dictationStart = dictation.start;
  const start = useCallback(() => {
    insertAt.current = selection.current;
    setFullBy(capBinds ? "cap" : "field");
    dictationStart();
  }, [capBinds, dictationStart]);

  const dismiss = dictation.dismiss;
  const noteSelection = useCallback((next: FieldSelection) => {
    selection.current = next;
  }, []);

  return {
    dictation,
    start,
    roomLeft,
    fullBy,
    noteSelection,
    /** A send takes a dictation notice with it; the next words go at the end. */
    sent: useCallback(() => {
      selection.current = null;
      dismiss();
    }, [dismiss]),
  };
}

/** A field's selection, as `onSelectionChange` reports it. */
export type FieldSelection = { start: number; end: number };

/**
 * Dictated words put in at `at` (a cursor, or a selection they replace) or,
 * with none, after what the field holds: a space between them and a word on
 * either side, and cut so the field stays within `max`.
 */
export function insertDictated(
  before: string,
  added: string,
  at: FieldSelection | null,
  max: number,
): string {
  const words = added.trim();
  if (!words) return before;
  const start = at === null ? before.length : clamp(at.start, before.length);
  const end =
    at === null ? before.length : clamp(Math.max(at.end, start), before.length);
  const head = at === null ? before.trimEnd() : before.slice(0, start);
  const tail = before.slice(end);
  const spaceBefore = head.length > 0 && !/\s$/.test(head) ? " " : "";
  const spaceAfter =
    tail.length > 0 && /^[^\s.,!?;:)\]}]/.test(tail) ? " " : "";
  const room =
    max - head.length - tail.length - spaceBefore.length - spaceAfter.length;
  if (room <= 0) return before.slice(0, max);
  const fitted = words.slice(0, room).trimEnd();
  return `${head}${spaceBefore}${fitted}${spaceAfter}${tail}`;
}

function clamp(n: number, length: number): number {
  return Math.min(Math.max(0, n), length);
}

/** Dictation's cleanup where nothing may reach Frapp Intelligence: the words as heard. */
const KEEP_AS_HEARD = async (): Promise<string | null> => null;

/**
 * Which cleanup a chat composer's dictation runs (#5772, #7628): Frapp's
 * tidy pass only where the conversation allows it, never a direct
 * conversation's words (#5826), else the words as heard. Today's composer
 * and the new tree's both choose here, so the rule is said once.
 */
export function dictationCleanup(
  tidy: boolean,
  clean: UseDictationOptions["clean"],
): UseDictationOptions["clean"] {
  return tidy ? clean : KEEP_AS_HEARD;
}

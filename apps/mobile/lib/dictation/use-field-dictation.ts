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
  // The field's selection as it last reported it. The field isn't drawn while
  // a try runs, so nothing moves it then: the words go where the cursor was
  // when the member started talking.
  const [selection, setSelection] = useState<FieldSelection | null>(null);
  const around = splitAt(value, selection);
  const roomLeft = around.room(max);
  const capBinds = cap !== undefined && cap < roomLeft;
  // Which limit the try started under, for the `full` notice's wording.
  const [fullBy, setFullBy] = useState<"field" | "cap">("field");
  const dictation = useDictation({
    clean,
    room: capBinds ? cap : roomLeft,
    onText: (text) => {
      const next = insertDictated(valueRef.current, text, selection, max);
      setValue(next.text);
      // The cursor after the new words, as the keyboard leaves it: the next
      // try goes on from there.
      setSelection({ start: next.caret, end: next.caret });
    },
  });

  const cancel = dictation.cancel;
  const lastTarget = useRef(target);
  useEffect(() => {
    if (lastTarget.current === target) return;
    lastTarget.current = target;
    setSelection(null);
    cancel();
  }, [target, cancel]);

  const dictationStart = dictation.start;
  const start = useCallback(() => {
    setFullBy(capBinds ? "cap" : "field");
    dictationStart();
  }, [capBinds, dictationStart]);

  const dismiss = dictation.dismiss;
  return {
    dictation,
    start,
    roomLeft,
    fullBy,
    /** What stands before and after the new words, for the words as heard. */
    around: { before: around.head, after: around.tail },
    noteSelection: setSelection,
    /** A send takes a dictation notice with it; the next words go at the end. */
    sent: useCallback(() => {
      setSelection(null);
      dismiss();
    }, [dismiss]),
  };
}

/** A field's selection, as `onSelectionChange` reports it. */
export type FieldSelection = { start: number; end: number };

/**
 * The field's words either side of where dictated words go: at `at` (a
 * cursor, or a selection they replace) or, with none, after what it holds.
 * A space goes between the new words and a word on either side, never before
 * punctuation. `room` is what the new words can take within `max`.
 */
function splitAt(value: string, at: FieldSelection | null) {
  const start = at === null ? value.length : clamp(at.start, value.length);
  const end =
    at === null ? value.length : clamp(Math.max(at.end, start), value.length);
  const head = at === null ? value.trimEnd() : value.slice(0, start);
  const tail = value.slice(end);
  const spaceBefore = head.length > 0 && !/\s$/.test(head) ? " " : "";
  const spaceAfter = /^[^\s.,!?;:)\]}]/.test(tail) ? " " : "";
  return {
    head,
    tail,
    spaceBefore,
    spaceAfter,
    room: (max: number) =>
      max - head.length - tail.length - spaceBefore.length - spaceAfter.length,
  };
}

/**
 * Dictated words put in where {@link splitAt} says, cut by whole characters
 * so the field stays within `max`, and where the caret goes after them.
 * Words that go in before more of the same sentence lose the full stop the
 * cleanup ends them with.
 */
export function insertDictated(
  before: string,
  added: string,
  at: FieldSelection | null,
  max: number,
): { text: string; caret: number } {
  const parts = splitAt(before, at);
  let words = added.trim();
  if (/^\s*[a-z]/.test(parts.tail)) words = words.replace(/\.$/, "");
  const room = parts.room(max);
  const fitted = Array.from(words);
  if (!words || room <= 0) {
    return { text: before.slice(0, max), caret: parts.head.length };
  }
  let cut = "";
  for (const character of fitted) {
    if (cut.length + character.length > room) break;
    cut += character;
  }
  cut = cut.trimEnd();
  const head = `${parts.head}${parts.spaceBefore}${cut}`;
  return {
    text: `${head}${cut ? parts.spaceAfter : ""}${parts.tail}`,
    caret: head.length,
  };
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

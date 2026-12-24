import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { useCallback, useEffect, useRef, useState } from "react";

/** What a copy button reads once it was pressed, in place of its own words. */
export const COPY_STATE_WORDS = {
  copied: MEMBER_CONTACT_COPY.copied,
  failed: "Couldn't copy",
} as const;

export type CopyShown = keyof typeof COPY_STATE_WORDS;

/**
 * What to copy: the words, or a promise of them where the press makes the
 * thing first (Make a link). It is asked for inside the press, since Safari
 * takes a clipboard write only there.
 */
export type CopySource = () => string | Promise<string>;

/** What the record says of a copy of many things at once: Copy emails. */
export type CopyFacts = { count: number; left_out: number };

/**
 * Thrown by a `CopySource` that turned out to have nothing to copy: the link
 * wasn't made, or the person moved on while it was. The clipboard refused
 * nothing, so no copy is recorded and the button says nothing.
 */
export class NothingToCopy extends Error {}

/**
 * What a copy button says about its last press, on web and the phone alike:
 * the button itself reads Copied for a moment, or Couldn't copy until the
 * next try, so nobody has to catch a toast to know (#8554).
 *
 * `key` names the thing copied (a link's id), so of several rows only its
 * own answers. `write` is the app's own `writeClipboard`, which records the
 * copy. `open` is for a sheet that stays mounted while closed: opening it
 * again starts clean.
 */
export function useCopyState(
  write: (
    value: CopySource,
    target: string,
    facts?: CopyFacts,
  ) => Promise<void>,
  copiedFor: number,
  open = true,
) {
  const [last, setLast] = useState<{ key: string; shown: CopyShown } | null>(
    null,
  );
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setLast(null);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  return {
    shownFor: (key: string): CopyShown | null =>
      last?.key === key ? last.shown : null,
    /** Copies `value` and answers whether the clipboard took it. */
    copy: async (
      key: string,
      value: CopySource,
      target: string,
      facts?: CopyFacts,
    ): Promise<boolean> => {
      // Cleared first, so a second refusal is seen and heard as an answer.
      stop();
      setLast(null);
      let shown: CopyShown = "copied";
      try {
        await write(value, target, facts);
      } catch (error) {
        if (error instanceof NothingToCopy) return false;
        shown = "failed";
      }
      stop();
      setLast({ key, shown });
      if (shown === "copied")
        timer.current = setTimeout(() => setLast(null), copiedFor);
      return shown === "copied";
    },
  };
}

export type CopyState = ReturnType<typeof useCopyState>;

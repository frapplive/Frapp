import { useEffect, useRef, useState } from "react";

/** What a copy button reads once it was pressed, in place of its own words. */
export const COPY_STATE_WORDS = {
  copied: "Copied",
  failed: "Couldn't copy",
} as const;

export type CopyShown = keyof typeof COPY_STATE_WORDS;

/**
 * What a worded copy button says about its last press, on web and the phone
 * alike: the button itself reads Copied for a moment, or Couldn't copy until
 * the next try, so nobody has to catch a toast to know (#8554).
 *
 * It lives beside the buttons, not in one, because what is copied may not
 * have had a button when it was asked for: Make a link copies the link it
 * makes, and the button that says so is the new link's. `key` names the
 * thing copied (a link's id), so of several rows only its own answers.
 *
 * `write` is the app's own `writeClipboard`, which records the copy.
 */
export function useCopyState(
  write: (value: string, target: string) => Promise<void>,
  copiedFor: number,
) {
  const [last, setLast] = useState<{ key: string; shown: CopyShown } | null>(
    null,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return {
    shownFor: (key: string): CopyShown | null =>
      last?.key === key ? last.shown : null,
    /**
     * Copies `value()` and answers whether the clipboard took it. A value
     * that can't be built (a join address with a bad origin) reads as a
     * copy that failed.
     */
    copy: async (
      key: string,
      value: () => string,
      target: string,
    ): Promise<boolean> => {
      let shown: CopyShown = "copied";
      try {
        await write(value(), target);
      } catch {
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

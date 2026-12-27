"use client";

import { Adding } from "@repo/ui/web/adding";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { pressAttributes } from "@repo/ui/web/press-name";

/**
 * What adds one more to a list being written, under it: "+ Add a decision".
 * The phone's `ui/add-more.tsx` on web.
 */
export function AddMore({
  track,
  words,
  onPress,
}: {
  track: string;
  words: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      onClick={onPress}
      className={cn(
        "fr:flex fr:cursor-pointer fr:self-start fr:rounded-control fr:border-0 fr:bg-transparent fr:py-0 fr:pr-3 fr:pl-0 fr:text-left fr:font-sans fr:transition-opacity fr:hover:opacity-over fr:active:opacity-pressed",
        FOCUS_CLASS,
        REACH_CLASS,
      )}
    >
      <Adding words={words} />
    </button>
  );
}

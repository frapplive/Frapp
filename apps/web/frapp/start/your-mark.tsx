"use client";

import type { CSSProperties } from "react";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import type { YourChapter } from "@repo/hooks/use-your-chapters";
import { ChapterMark } from "@repo/ui/web/chapter-mark";

/** One of the reader's chapters by its letters, on its own colour. */
export function YourMark({
  chapter: { name, letters, accent },
  size = "large",
}: {
  chapter: YourChapter;
  /** `small` leads a menu's row. */
  size?: "large" | "small";
}) {
  return (
    <span
      className="fr:flex"
      style={accent ? (chapterAccentVars(accent) as CSSProperties) : undefined}
    >
      <ChapterMark name={name} text={letters} size={size} />
    </span>
  );
}

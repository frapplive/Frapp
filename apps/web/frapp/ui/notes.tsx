"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Note, type NoteLay } from "@repo/ui/web/note";
import { cn } from "./cn";
import { EmojiText } from "./emoji";
import { FOCUS_CLASS } from "./focus";
import { ContextMenu, type MenuEntries } from "./menu";
import { pressAttributes } from "./press-name";
import type { SymbolIcon } from "./symbol";

/** A ticket or a note that is pressed: the paper is the button. */
export const PAPER_CLASS =
  "fr:block fr:w-full fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-inherit fr:no-underline fr:transition-opacity fr:active:opacity-pressed fr:aria-disabled:cursor-default";

export type NoteBox = {
  done: boolean;
  label: string;
  track: string;
  onPress: () => void;
};

/** How far a press reaches past the box drawn: its corner, or its whole end. */
const BOX_CLASSES = {
  small: "fr:inset-y-0 fr:w-control",
  strip: "fr:inset-y-0 fr:w-touch",
  square: "fr:top-0 fr:size-touch",
} as const;

/**
 * A note under the pointer, the phone's `ui/notes.tsx` on web. Its box is a
 * button of its own over the drawing, beside the note's and not inside it, so
 * a keyboard finds both. It goes to `href`, or a press is `onOpen`'s.
 */
export function PressedNote({
  track,
  title,
  line,
  late = false,
  icon: Icon,
  lead,
  box = null,
  lay = { size: "small" },
  menu,
  menuLabel = title,
  href,
  current = false,
  warm,
  onOpen,
}: {
  track: string;
  title: string;
  line: string;
  late?: boolean;
  /** What it is, where there is no box. */
  icon: SymbolIcon;
  /** Whose it is, drawn in the symbol's place: a face. */
  lead?: ReactNode;
  box?: NoteBox | null;
  /** Among others in a page, or left out, small in the sidebar. */
  lay?: NoteLay | { size: "small" };
  /** Its right click. */
  menu?: MenuEntries;
  menuLabel?: string;
  href?: string;
  /** What it goes to is open beside it. */
  current?: boolean;
  /** `warmsAddress` of where `onOpen` goes. */
  warm?: { "data-warm": string };
  onOpen?: () => void;
}) {
  const isLate = late && !box?.done;
  const press = {
    ...pressAttributes(track),
    "aria-label": `${title}, ${line}`,
    className: cn(PAPER_CLASS, "fr:h-full", FOCUS_CLASS),
  };
  const paper = (
    <Note
      title={<EmojiText text={title} />}
      line={line}
      late={isLate}
      box={box ? (box.done ? "done" : "open") : undefined}
      lead={
        lead ?? (
          <Icon
            aria-hidden="true"
            className={
              lay.size === "small" ? "fr:size-icon-small" : "fr:size-icon"
            }
          />
        )
      }
      {...lay}
    />
  );
  const note = (
    <div className="fr:relative fr:min-w-0 fr:flex-1">
      {href ? (
        <Link href={href} aria-current={current || undefined} {...press}>
          {paper}
        </Link>
      ) : (
        <button
          type="button"
          aria-disabled={onOpen ? undefined : true}
          {...warm}
          onClick={onOpen}
          {...press}
        >
          {paper}
        </button>
      )}
      {box ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={box.done}
          aria-label={box.label}
          {...pressAttributes(box.track)}
          onClick={box.onPress}
          className={cn(
            "fr:absolute fr:left-0 fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent",
            BOX_CLASSES[lay.size],
            FOCUS_CLASS,
          )}
        />
      ) : null}
    </div>
  );
  if (!menu || (typeof menu !== "function" && menu.length === 0)) return note;
  return (
    <ContextMenu entries={menu} label={menuLabel}>
      {note}
    </ContextMenu>
  );
}

/** Notes laid out: one alone is a strip, and more are squares in twos. */
export function NoteGrid({ children }: { children: readonly ReactNode[] }) {
  return (
    <div
      className={
        children.length === 1
          ? "fr:flex"
          : "fr:grid fr:grid-cols-2 fr:gap-x-3 fr:gap-y-4"
      }
    >
      {children}
    </div>
  );
}

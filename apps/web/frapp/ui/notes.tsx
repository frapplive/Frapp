"use client";

import type { ReactNode } from "react";
import type { PaperBox } from "@repo/hooks/paper-box";
import { Note, type NoteLay } from "@repo/ui/web/note";
import { EmojiText } from "./emoji";
import type { MenuEntries } from "./menu";
import { BoxPress, PressedPaper } from "./paper";
import type { SymbolIcon } from "./symbol";

/** How far a press reaches past the box drawn: its corner, or its whole end. */
const BOX_CLASSES = {
  small: "fr:inset-y-0 fr:w-control",
  strip: "fr:inset-y-0 fr:w-touch",
  square: "fr:top-0 fr:size-touch",
} as const;

/**
 * A note under the pointer, the phone's `ui/notes.tsx` on web. One that is
 * open beside the list lies straight, with a ring round it.
 */
export function PressedNote({
  title,
  line,
  late = false,
  icon: Icon,
  lead,
  box = null,
  lay = { size: "small" },
  menuLabel = title,
  current = false,
  ...press
}: {
  track: string;
  title: string;
  line: string;
  late?: boolean;
  /** What it is, where there is no box. */
  icon: SymbolIcon;
  /** Whose it is, drawn in the symbol's place: a face. */
  lead?: ReactNode;
  box?: PaperBox | null;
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
  return (
    <PressedPaper
      {...press}
      label={`${title}, ${line}`}
      menuLabel={menuLabel}
      current={current}
      over={
        box ? <BoxPress box={box} className={BOX_CLASSES[lay.size]} /> : null
      }
    >
      <Note
        title={<EmojiText text={title} />}
        line={line}
        late={late && !box?.done}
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
        lean={current || lay.size === "small" ? undefined : lay.lean}
      />
    </PressedPaper>
  );
}

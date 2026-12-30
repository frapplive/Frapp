"use client";

import { useState, type ReactNode } from "react";
import { moreLabel } from "@repo/validation";
import { cn } from "../ui/cn";
import { ContextMenu, MoreMenu, type MenuEntry } from "@repo/ui/web/menu";

/**
 * An album's or a photo's menu (R4Menus): a right click on the tile, and the
 * "..." in its corner, shown under the pointer, on focus, while open and
 * always on a touch screen, as a row's "..." is (`recruitment/list.tsx`).
 * The "..." sits on the pane's own surface so it reads over any photo.
 * With no entries (an album a member can't change, a photo while a cover is
 * being picked) the tile has neither.
 */
export function TileMenu({
  name,
  entries,
  busy = false,
  className,
  children,
}: {
  /** The tile's name: the menu is "More for <name>". */
  name: string;
  entries: readonly MenuEntry[];
  /** A write is running on it: dimmed in place, and nothing to press. */
  busy?: boolean;
  /** The room it takes in its grid. */
  className?: string;
  /** The tile itself: one element that takes a ref and spreads its props. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const body = (
    <li
      aria-busy={busy || undefined}
      className={cn(
        "fr:group fr:relative fr:min-w-0",
        busy && "fr:pointer-events-none fr:opacity-disabled",
        className,
      )}
    >
      {children}
      {entries.length > 0 ? (
        <span
          className={cn(
            "fr:absolute fr:top-1.5 fr:right-1.5 fr:rounded-control fr:bg-pane fr:transition-opacity fr:duration-micro",
            open
              ? "fr:opacity-shown"
              : "fr:opacity-hidden fr:group-hover:opacity-shown fr:focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown",
          )}
        >
          <MoreMenu
            label={moreLabel(name)}
            entries={entries}
            size="small"
            onOpenChange={setOpen}
          />
        </span>
      ) : null}
    </li>
  );
  // Wrapped with no entries too: they can land on a drawn tile, which must
  // stay the same one under a press.
  return (
    <ContextMenu entries={entries} label={moreLabel(name)}>
      {body}
    </ContextMenu>
  );
}

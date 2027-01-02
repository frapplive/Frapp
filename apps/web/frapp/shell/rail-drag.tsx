"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  arrangeEntries,
  categoryMovedAnnouncement,
  movedAnnouncement,
  useArrangeChannels,
  type ArrangeCategoryInput,
  type ArrangeChannelInput,
} from "@repo/hooks";
import {
  railCategoryMove,
  railChannelMove,
  railGroupMovable,
  railRowMovable,
  type RailItem,
} from "@repo/hooks/rail-arrange";
import { categorySectionKey } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import {
  GRIP_CLASS,
  HELD_ROW_CLASS,
  SLIDING_ROW_CLASS,
  useDragList,
} from "@repo/ui/web/drag-list";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, toast } from "@repo/ui/web/toast";

/** The rows a drawn section gives the rail, in order: its heading, then its channels. */
export function railItems(
  sections: readonly { key: string; rows: readonly { id: string }[] }[],
  withHeadings: boolean,
): RailItem[] {
  return sections.flatMap((section): RailItem[] => [
    ...(withHeadings
      ? [{ kind: "heading" as const, sectionKey: section.key }]
      : []),
    ...section.rows.map((row) => ({
      kind: "channel" as const,
      id: row.id,
      sectionKey: section.key,
    })),
  ]);
}

/**
 * Drag to arrange the chapter's channels in the rail (#7899 row 13), for
 * whoever may manage channels, as the phone's Arrange channels does
 * (`apps/mobile/frapp/chat/arrange-screen.tsx`). The row itself is what a
 * mouse drags, as in Discord's and Slack's sidebars: a press that moves a
 * few pixels picks it up, and one that doesn't opens the channel or folds the
 * category. Nothing changes under the pointer, since a member passes over
 * these rows far more often than anyone arranges them (Paul, 2026-12-14: the
 * grip that took the #'s place on hover went). The rows it passes slide out of
 * its way (the kit's `useDragList`, as Settings' categories drag).
 *
 * A channel dropped under another heading moves into that category. A
 * category dragged by its heading takes its channels with it: they fold away
 * under it while it is held, and the other groups stay as they are (Paul,
 * 2027-01-01). Pinned and Channels stay first.
 *
 * A grip over the row's own symbol shows only when the keyboard reaches it:
 * its up and down arrows move the channel a row, over a heading into the next
 * section, or the category one place, and where it landed is said ("general
 * moved to 2 of 3 in Committees"). On a touch screen a finger drags a channel
 * by it, unseen; a finger on a heading folds it and no more.
 *
 * The drop is read against the rows drawn and saved against the chapter's
 * whole order (`railChannelMove`, `railCategoryMove`), at once, and its toast
 * offers Undo (`useArrangeChannels`). A channel in Pinned or System has no
 * grip, and nothing moves while offline or while a save is out. Unread only
 * draws no headings, so it draws no grips.
 */
export function useRailDrag({
  items,
  channels,
  categories,
  enabled,
}: {
  /** The rows drawn, in order (`railItems`). */
  items: readonly RailItem[];
  channels: readonly ArrangeChannelInput[];
  categories: readonly ArrangeCategoryInput[];
  /** `channels:manage`, with headings drawn. */
  enabled: boolean;
}) {
  const arrange = useArrangeChannels({ toast, errorToast });
  const { isOffline } = useNetwork();
  const [said, setSaid] = useState("");
  const entries = useMemo(
    () => arrangeEntries(channels, categories),
    [channels, categories],
  );
  // A category alone in the rail has nothing to move among.
  const groupsMove = items.filter(railGroupMovable).length > 1;
  const movable = (item: RailItem | undefined) =>
    enabled && (railRowMovable(item) || (groupsMove && railGroupMovable(item)));

  const sortable = useDragList({
    list: "Chat's channels",
    rows: items.map((item) => ({
      key: railKey(item),
      head:
        item.kind === "channel" ? undefined : movable(item) ? "moves" : "stays",
    })),
    disabled: !enabled || isOffline || arrange.waiting,
    onMove: (from, to) => {
      const moved = railChannelMove(items, from, to, entries);
      if (!moved) return false;
      setSaid(movedAnnouncement(moved));
      void arrange.moveChannel(entries, moved);
    },
    onMoveGroup: (from, place) => {
      const moved = railCategoryMove(items, from, place, categories);
      if (!moved) return false;
      setSaid(categoryMovedAnnouncement(moved));
      void arrange.moveCategory(categories, moved);
    },
  });

  /**
   * Row `index` of the rail, wrapped so it can be measured and slide, with
   * the grip over its symbol when it can move. `after` rides along under the
   * row (a channel's threads, #8210): it slides with it, and follows the grip
   * in the tab order, but the grip covers the row only.
   */
  function row(
    index: number,
    label: string,
    node: ReactNode,
    after?: ReactNode,
  ) {
    const item = items[index]!;
    const heading = item.kind === "heading";
    const drags = movable(item);
    return (
      <div
        key={railKey(item)}
        ref={sortable.rowRef(index)}
        style={sortable.rowStyle(index)}
        {...(drags ? sortable.rowDragProps(index, label) : {})}
        className={cn(
          "fr:group/rail-row fr:relative fr:shrink-0",
          drags && "fr:select-none",
          sortable.dragging !== index
            ? SLIDING_ROW_CLASS
            : // A heading draws its own (`ListHeading`), under the gap over it.
              !heading && cn(HELD_ROW_CLASS, "fr:rounded-control"),
        )}
      >
        {node}
        {/* The row drags under a mouse; this grip is the keyboard's. */}
        {drags ? (
          <button
            type="button"
            {...sortable.handleProps(index, label)}
            data-rail-grip=""
            className={cn(
              "fr:absolute fr:left-1 fr:text-text-faint",
              GRIP_CLASS,
              // A mouse drags the row and clicks through to it; a touch
              // screen, with no hover to show anything, drags by this grip.
              "fr:pointer-events-none fr:opacity-hidden fr:focus-visible:opacity-shown",
              heading
                ? "fr:bottom-0 fr:h-chip"
                : "fr:top-0 fr:h-nav-row-dense fr:pointer-coarse:pointer-events-auto",
              FOCUS_CLASS,
            )}
          >
            <Symbol name="grip" size="small" />
          </button>
        ) : null}
        {after}
      </div>
    );
  }

  return {
    row,
    /**
     * How many channels go with the heading at `index` while it is held, all
     * of the category's own; none for any other row.
     */
    heldCount: (index: number) => {
      const item = items[index];
      if (sortable.dragging !== index || item?.kind !== "heading")
        return undefined;
      return entries.filter(
        (entry) =>
          entry.kind === "channel" &&
          entry.categoryId !== null &&
          categorySectionKey(entry.categoryId) === item.sectionKey,
      ).length;
    },
    /** Where the last move landed, for a screen reader. */
    live: enabled ? (
      <p aria-live="polite" className="fr:sr-only">
        {said}
      </p>
    ) : null,
  };
}

/** A drawn row's own key. A channel is in one section at a time. */
function railKey(item: RailItem): string {
  return item.kind === "heading"
    ? `section-${item.sectionKey}`
    : `${item.sectionKey}-${item.id}`;
}

"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ARRANGE_CHANNELS_WORDS,
  arrangeEntries,
  movedAnnouncement,
  useReorderChannels,
  type ArrangeCategoryInput,
  type ArrangeChannelInput,
} from "@repo/hooks";
import {
  railChannelMove,
  railRowMovable,
  type RailItem,
} from "@repo/hooks/rail-arrange";
import { useNetwork } from "@/lib/providers/network-provider";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { GRIP_CLASS, HELD_ROW_CLASS, SLIDING_ROW_CLASS } from "../ui/sortable";
import { useSortableList } from "../ui/sortable-list";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";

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
 * Hides a row's # while its grip shows in the same place: only when the
 * keyboard is on the grip, never on hover (Paul, 2026-12-14).
 */
export const RAIL_LEAD_UNDER_GRIP_CLASS =
  "fr:group-has-[[data-rail-grip]:focus-visible]/rail-row:opacity-hidden";

/**
 * Drag to arrange the chapter's channels in the rail (#7899 row 13), for
 * whoever may manage channels, as the phone's Arrange channels does
 * (`apps/mobile/frapp/chat/arrange-screen.tsx`). The row itself is what a
 * mouse drags, as in Discord's and Slack's sidebars: a press that moves a
 * few pixels picks it up, and one that doesn't opens the channel. Nothing
 * changes under the pointer, since a member passes over these rows far
 * more often than anyone arranges them (Paul, 2026-12-14: the grip that
 * took the #'s place on hover went). The rows it passes slide out of its
 * way (the kit's `useSortableList`, as Settings' categories drag), and a
 * channel dropped under another heading moves into that category. A grip
 * over the # shows only when the keyboard reaches it, and on a touch
 * screen a finger drags by it (unseen, over the #): its up and down
 * arrows move the channel a row, over a heading into the next
 * section, and where it landed is said ("general moved to 2 of 3 in
 * Committees").
 *
 * The drop is read against the rows drawn and saved against the chapter's
 * whole order (`railChannelMove`), at once, through `useReorderChannels`,
 * which shows the new order straight away and puts it back if the server
 * refuses. A channel in Pinned or System has no grip, and the grips wait
 * while offline or while a save is out. Unread only draws no headings, so
 * it draws no grips.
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
  const reorder = useReorderChannels();
  const { isOffline } = useNetwork();
  const [said, setSaid] = useState("");
  const entries = useMemo(
    () => arrangeEntries(channels, categories),
    [channels, categories],
  );
  const waiting = isOffline || reorder.isPending;
  // The moved channel's grip takes the focus back once the list has redrawn
  // with it in its new place.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    const grip = document.querySelector<HTMLElement>(
      `[data-rail-grip="${CSS.escape(id)}"]`,
    );
    // One try: a row the list no longer draws (filed into a folded
    // category) mustn't take the focus on some later redraw.
    refocus.current = null;
    grip?.focus();
  }, [channels]);

  const sortable = useSortableList({
    count: items.length,
    disabled: !enabled || waiting,
    onMove: (from, to) => {
      const held = items[from];
      const moved = railChannelMove(items, from, to, entries);
      if (!moved || held?.kind !== "channel") return;
      if (
        typeof document !== "undefined" &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement.dataset.railGrip === held.id
      ) {
        refocus.current = held.id;
      }
      setSaid(
        movedAnnouncement(
          moved.entries,
          moved.entries.findIndex(
            (entry) => entry.kind === "channel" && entry.id === held.id,
          ),
        ),
      );
      reorder.mutateAsync(moved.write).catch((error: unknown) =>
        errorToast({
          line: failureLine(error, ARRANGE_CHANNELS_WORDS.saveFailed),
          track: "rail-drag: save failed",
        }),
      );
    },
  });

  /**
   * Row `index` of the rail, wrapped so it can be measured and slide, with
   * the grip over its # when it's a channel that can move. `after` rides
   * along under the row (a channel's threads, #8210): it slides with it,
   * and follows the grip in the tab order, but the grip covers the row only.
   */
  function row(
    index: number,
    key: string,
    label: string,
    node: ReactNode,
    after?: ReactNode,
  ) {
    const item = items[index];
    const movable = enabled && railRowMovable(item);
    const dragging = sortable.dragging === index;
    const handle = movable ? sortable.handleProps(index, label) : null;
    const draggable = handle && item?.kind === "channel";
    return (
      <div
        key={key}
        ref={sortable.rowRef(index)}
        style={sortable.rowStyle(index)}
        {...(draggable ? sortable.rowDragProps(index, label) : {})}
        className={cn(
          "fr:group/rail-row fr:relative fr:shrink-0",
          draggable && "fr:select-none",
          dragging
            ? cn(HELD_ROW_CLASS, "fr:rounded-control")
            : SLIDING_ROW_CLASS,
        )}
      >
        {node}
        {/* The row drags under a mouse; this grip is the keyboard's. */}
        {handle && item?.kind === "channel" ? (
          <button
            type="button"
            {...handle}
            data-rail-grip={item.id}
            className={cn(
              "fr:absolute fr:top-0 fr:left-1 fr:h-nav-row-dense",
              GRIP_CLASS,
              // A mouse drags the row and clicks through to it; a touch
              // screen, with no hover to show anything, drags by this grip.
              "fr:pointer-events-none fr:pointer-coarse:pointer-events-auto fr:opacity-hidden fr:focus-visible:opacity-shown",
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
    /** Whether row `index` shows a grip, so its # makes way. */
    grips: (index: number) => enabled && railRowMovable(items[index]),
    /** Where the last move landed, for a screen reader. */
    live: enabled ? (
      <p aria-live="polite" className="fr:sr-only">
        {said}
      </p>
    ) : null,
  };
}

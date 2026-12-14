"use client";

import { GripVertical } from "lucide-react";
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
import { FOCUS_CLASS } from "../ui/focus";
import { useSortableList } from "../ui/sortable-list";
import { toast } from "../ui/toast";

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

/** Hides a row's # while its grip shows in the same place. */
export const RAIL_LEAD_UNDER_GRIP_CLASS =
  "fr:group-hover/rail-row:opacity-hidden fr:group-focus-within/rail-row:opacity-hidden";

/**
 * Drag to arrange the chapter's channels in the rail (#7899 row 13), for
 * whoever may manage channels, as the phone's Arrange channels does
 * (`apps/mobile/frapp/chat/arrange-screen.tsx`). A channel's grip shows over
 * its # under the pointer and on focus; the rows it passes slide out of its
 * way (the kit's `useSortableList`, as Settings' categories drag), and a
 * channel dropped under another heading moves into that category. Focused,
 * the grip's up and down arrows move it a row, over a heading into the next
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
    if (!grip) return;
    refocus.current = null;
    grip.focus();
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
      reorder
        .mutateAsync(moved.write)
        .catch(() => toast({ line: ARRANGE_CHANNELS_WORDS.saveFailed }));
    },
  });

  /**
   * Row `index` of the rail, wrapped so it can be measured and slide, with
   * the grip over its # when it's a channel that can move.
   */
  function row(index: number, key: string, label: string, node: ReactNode) {
    const item = items[index];
    const movable = enabled && railRowMovable(item);
    const dragging = sortable.dragging === index;
    const handle = movable ? sortable.handleProps(index, label) : null;
    return (
      <div
        key={key}
        ref={sortable.rowRef(index)}
        style={sortable.rowStyle(index)}
        className={cn(
          "fr:group/rail-row fr:relative fr:shrink-0",
          dragging
            ? "fr:z-sticky fr:rounded-control fr:bg-held fr:shadow-float"
            : "fr:transition-transform fr:duration-micro fr:motion-reduce:transition-none",
        )}
      >
        {node}
        {handle && item?.kind === "channel" ? (
          <button
            type="button"
            {...handle}
            data-rail-grip={item.id}
            className={cn(
              "fr:absolute fr:inset-y-0 fr:left-1 fr:grid fr:w-6 fr:cursor-grab fr:touch-none fr:place-items-center fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-faint fr:hover:text-text-muted fr:active:cursor-grabbing fr:disabled:cursor-default",
              dragging
                ? "fr:opacity-shown"
                : "fr:opacity-hidden fr:group-hover/rail-row:opacity-shown fr:focus-visible:opacity-shown",
              FOCUS_CLASS,
            )}
          >
            <GripVertical aria-hidden="true" className="fr:size-icon-small" />
          </button>
        ) : null}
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

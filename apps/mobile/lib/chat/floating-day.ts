import { useState } from "react";
import type { ViewabilityConfigCallbackPair, ViewToken } from "react-native";
import type { ThreadRow } from "@repo/chat-core/blocks";
import { dayDividerLabel } from "@repo/chat-core/grouping";
import type { RowPlacement } from "./thread-layout";

/** What the floating day reads off the list's last viewability reports. */
export interface FloatingDayView {
  /** The top row on screen: the oldest with any of it showing. */
  top: { key: string; createdAt: string } | null;
  /** The rows wholly on screen, by key; a row's divider is at its top. */
  whole: ReadonlySet<string>;
}

const NOTHING_IN_VIEW: FloatingDayView = { top: null, whole: new Set() };

/**
 * Which day the floating label over a thread names (#6325), or `null` while
 * none should show: the top row's day, unless that row starts its day and is
 * wholly on screen, when its own divider already says it.
 */
export function floatingDayLabel(
  view: FloatingDayView,
  layout: ReadonlyMap<string, RowPlacement>,
): string | null {
  const { top, whole } = view;
  if (!top) return null;
  if (layout.get(top.key)?.startsDay && whole.has(top.key)) return null;
  return dayDividerLabel(top.createdAt) || null;
}

function rowOf(token: ViewToken): ThreadRow | null {
  const item = token.item as ThreadRow | null | undefined;
  return item?.message ? item : null;
}

/**
 * The viewability pairs that track the floating day over an inverted thread,
 * and what they last saw. Pass the pairs to the `FlatList` (with any of the
 * screen's own) through `viewabilityConfigCallbackPairs`; they are made once,
 * since a `FlatList` refuses new ones after mount.
 *
 * The list is inverted, so the oldest row on screen, the highest index, is the
 * one at the top. One pair hears any row with a pixel showing, the other only
 * rows wholly on screen.
 */
export function useFloatingDayView(): {
  view: FloatingDayView;
  pairs: ViewabilityConfigCallbackPair[];
} {
  const [view, setView] = useState<FloatingDayView>(NOTHING_IN_VIEW);
  const [pairs] = useState<ViewabilityConfigCallbackPair[]>(() => [
    {
      viewabilityConfig: {
        itemVisiblePercentThreshold: 0,
        minimumViewTime: 0,
      },
      onViewableItemsChanged: ({ viewableItems }) => {
        let top: { index: number; row: ThreadRow } | null = null;
        for (const token of viewableItems) {
          const row = rowOf(token);
          if (!row || typeof token.index !== "number") continue;
          if (!top || token.index > top.index) {
            top = { index: token.index, row };
          }
        }
        const next = top
          ? {
              key: top.row.message.client_message_id,
              createdAt: top.row.message.created_at,
            }
          : null;
        setView((prev) =>
          prev.top?.key === next?.key && prev.top?.createdAt === next?.createdAt
            ? prev
            : { ...prev, top: next },
        );
      },
    },
    {
      viewabilityConfig: {
        itemVisiblePercentThreshold: 100,
        minimumViewTime: 0,
      },
      onViewableItemsChanged: ({ viewableItems }) => {
        const whole = new Set<string>();
        for (const token of viewableItems) {
          const row = rowOf(token);
          if (row) whole.add(row.message.client_message_id);
        }
        setView((prev) => ({ ...prev, whole }));
      },
    },
  ]);
  return { view, pairs };
}

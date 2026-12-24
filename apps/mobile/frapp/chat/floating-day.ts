import { useEffect, useRef, useState } from "react";
import type { ViewabilityConfigCallbackPair, ViewToken } from "react-native";
import { dayDividerLabel } from "@repo/chat-core/grouping";

/** What the floating day reads off the list's last reports. */
export interface FloatingDayView {
  /** The top row on screen, by key: the oldest with any of it showing. */
  top: string | null;
  /** The rows wholly on screen, by key; a row's day line is at its top. */
  whole: ReadonlySet<string>;
}

/** What it reads off a drawn row. */
export interface FloatingDayRow {
  startsDay: boolean;
  row: { message: { client_message_id: string; created_at: string } };
}

const NOTHING_SEEN: FloatingDayView = { top: null, whole: new Set() };

const keyOf = (item: FloatingDayRow) => item.row.message.client_message_id;

/**
 * Which day the label floating over a conversation names (#6325), or `null`
 * for none: the top row's, unless that row starts its day and is wholly on
 * screen, its day line with it. A row the current rows don't hold (the last
 * channel's, before this list has reported) names nothing.
 */
export function floatingDayLabel(
  { top, whole }: FloatingDayView,
  rows: readonly FloatingDayRow[],
): string | null {
  const entry = rows.find((item) => keyOf(item) === top);
  if (!entry || (entry.startsDay && whole.has(keyOf(entry)))) return null;
  return dayDividerLabel(entry.row.message.created_at) || null;
}

/**
 * Tracks the floating day over the timeline's inverted list. Its `pairs` go
 * to the `FlatList` through `viewabilityConfigCallbackPairs`; they are made
 * once, since a `FlatList` refuses new ones after mount.
 *
 * The reports land in a ref and only the label is state, so the screen
 * re-renders when the label changes (at a day boundary), not on every row
 * that scrolls by. A new `channelId` forgets the last list's reports.
 *
 * The list is inverted, so the oldest row on screen, the highest index, is
 * the one at the top. One pair hears any row with a pixel showing, the other
 * only rows wholly on screen.
 */
export function useFloatingDay(
  rows: readonly FloatingDayRow[],
  channelId: string | null,
) {
  const [label, setLabel] = useState<string | null>(null);
  const view = useRef(NOTHING_SEEN);
  const rowsRef = useRef(rows);
  const [see] = useState(() => (seen: Partial<FloatingDayView>) => {
    view.current = { ...view.current, ...seen };
    setLabel(floatingDayLabel(view.current, rowsRef.current));
  });

  useEffect(() => {
    rowsRef.current = rows;
    see({});
  }, [rows, see]);

  // A channel switch keeps the screen and remounts the list, which sends no
  // last report: forget the old one until the new list reports.
  useEffect(() => {
    see(NOTHING_SEEN);
  }, [channelId, see]);

  const [pairs] = useState(() => {
    const pair = (
      itemVisiblePercentThreshold: number,
      seen: (shown: ViewToken<FloatingDayRow>[]) => Partial<FloatingDayView>,
    ): ViewabilityConfigCallbackPair => ({
      viewabilityConfig: { itemVisiblePercentThreshold, minimumViewTime: 0 },
      onViewableItemsChanged: ({ viewableItems }) => see(seen(viewableItems)),
    });
    return [
      pair(0, (shown) => {
        const top = shown.reduce<ViewToken<FloatingDayRow> | null>(
          (last, token) =>
            (token.index ?? -1) > (last?.index ?? -1) ? token : last,
          null,
        );
        return { top: top && keyOf(top.item) };
      }),
      pair(100, (shown) => ({
        whole: new Set(shown.map((token) => keyOf(token.item))),
      })),
    ];
  });

  return { label, pairs };
}

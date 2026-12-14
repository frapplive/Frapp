import { useEffect, useRef, useState } from "react";
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ViewabilityConfigCallbackPair,
  ViewToken,
} from "react-native";
import type { ThreadRow } from "@repo/chat-core/blocks";
import { calendarDayKey, dayDividerLabel } from "@repo/chat-core/grouping";
import type { RowPlacement } from "./thread-layout";

/** What the floating day reads off the list's last reports. */
export interface FloatingDayView {
  /** The top row on screen: the oldest with any of it showing. */
  top: { key: string; createdAt: string } | null;
  /** The rows wholly on screen, by key; a row's divider is at its top. */
  whole: ReadonlySet<string>;
  /** Whether any of the message heading the list (a thread's parent) shows. */
  headShown: boolean;
}

/**
 * Which day the floating label over a thread names (#6325), or `null` while
 * none should show.
 *
 * - While a thread's parent shows (`head`, the message in the list's footer,
 *   which is no row and draws no divider), its day, unless the oldest reply
 *   starts that same day wholly on screen, its divider saying it already.
 * - Otherwise the top row's day, unless that row starts its day and is wholly
 *   on screen. A row the current rows don't hold (the last channel's, before
 *   this list has reported) names nothing.
 */
export function floatingDayLabel(
  view: FloatingDayView,
  layout: ReadonlyMap<string, RowPlacement>,
  head: { createdAt: string; oldestKey: string | null } | null = null,
): string | null {
  const { top, whole, headShown } = view;
  if (head && headShown) {
    const oldest = head.oldestKey;
    const oldestStartsSameDay =
      oldest !== null &&
      layout.get(oldest)?.startsDay &&
      whole.has(oldest) &&
      top?.key === oldest &&
      calendarDayKey(top.createdAt) === calendarDayKey(head.createdAt);
    if (oldestStartsSameDay) return null;
    return dayDividerLabel(head.createdAt) || null;
  }
  if (!top) return null;
  const placement = layout.get(top.key);
  if (!placement) return null;
  if (placement.startsDay && whole.has(top.key)) return null;
  return dayDividerLabel(top.createdAt) || null;
}

/**
 * The row a list item draws: a thread row itself (today's screens), or one
 * the new look's timeline wraps with its run and day (`{ row }`, #7870).
 */
function rowOf(token: ViewToken): ThreadRow | null {
  const item = token.item as
    | (ThreadRow & { row?: undefined })
    | { row: ThreadRow; message?: undefined }
    | null
    | undefined;
  if (!item) return null;
  if (item.row?.message) return item.row;
  return item.message ? (item as ThreadRow) : null;
}

/** The list's own measurements, for telling whether its footer shows. */
interface ListMetrics {
  offset: number;
  viewport: number;
  content: number;
  head: number;
}

/**
 * Whether any of an inverted list's footer (drawn at the top) is on screen:
 * the footer is the last `head` points of the content, and the screen shows
 * `offset` to `offset + viewport` measured from the newest end.
 */
export function headShownIn(metrics: ListMetrics): boolean {
  const { offset, viewport, content, head } = metrics;
  if (head <= 0 || viewport <= 0 || content <= 0) return false;
  return offset + viewport > content - head;
}

/**
 * Tracks the floating day over an inverted thread (#6325). Pass `pairs` to the
 * `FlatList` through `viewabilityConfigCallbackPairs` (with any of the
 * screen's own); they are made once, since a `FlatList` refuses new ones after
 * mount. A list headed by a thread's parent also passes `head` and wires
 * `onScroll`, `onLayout`, `onContentSizeChange` and the footer's `onHeadLayout`.
 *
 * The reports land in refs and only the label is state, so the screen
 * re-renders when the label changes (at a day boundary), not on every row
 * that scrolls by. `resetKey` (the channel) forgets the last list's reports.
 *
 * The list is inverted, so the oldest row on screen, the highest index, is the
 * one at the top. One pair hears any row with a pixel showing, the other only
 * rows wholly on screen.
 */
export function useFloatingDay({
  layout,
  resetKey = null,
  head = null,
}: {
  layout: ReadonlyMap<string, RowPlacement>;
  resetKey?: string | null;
  head?: { createdAt: string; oldestKey: string | null } | null;
}) {
  const [label, setLabel] = useState<string | null>(null);
  const view = useRef<FloatingDayView>({
    top: null,
    whole: new Set(),
    headShown: false,
  });
  const metrics = useRef<ListMetrics>({
    offset: 0,
    viewport: 0,
    content: 0,
    head: 0,
  });
  const inputs = useRef({ layout, head });
  const [update] = useState(() => () => {
    view.current.headShown = headShownIn(metrics.current);
    setLabel(
      floatingDayLabel(
        view.current,
        inputs.current.layout,
        inputs.current.head,
      ),
    );
  });

  useEffect(() => {
    inputs.current = { layout, head };
    update();
  }, [layout, head, update]);

  // A channel switch keeps the screen and remounts the list, which sends no
  // last report: forget the old one until the new list reports.
  useEffect(() => {
    view.current = { top: null, whole: new Set(), headShown: false };
    metrics.current = { offset: 0, viewport: 0, content: 0, head: 0 };
    update();
  }, [resetKey, update]);

  const [handlers] = useState(() => ({
    pairs: [
      {
        viewabilityConfig: {
          itemVisiblePercentThreshold: 0,
          minimumViewTime: 0,
        },
        onViewableItemsChanged: ({
          viewableItems,
        }: {
          viewableItems: ViewToken[];
        }) => {
          let top: { index: number; row: ThreadRow } | null = null;
          for (const token of viewableItems) {
            const row = rowOf(token);
            if (!row || typeof token.index !== "number") continue;
            if (!top || token.index > top.index) {
              top = { index: token.index, row };
            }
          }
          view.current.top = top
            ? {
                key: top.row.message.client_message_id,
                createdAt: top.row.message.created_at,
              }
            : null;
          update();
        },
      },
      {
        viewabilityConfig: {
          itemVisiblePercentThreshold: 100,
          minimumViewTime: 0,
        },
        onViewableItemsChanged: ({
          viewableItems,
        }: {
          viewableItems: ViewToken[];
        }) => {
          const whole = new Set<string>();
          for (const token of viewableItems) {
            const row = rowOf(token);
            if (row) whole.add(row.message.client_message_id);
          }
          view.current.whole = whole;
          update();
        },
      },
    ] satisfies ViewabilityConfigCallbackPair[],
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      metrics.current.offset = contentOffset.y;
      metrics.current.content = contentSize.height;
      metrics.current.viewport = layoutMeasurement.height;
      update();
    },
    onLayout: (event: LayoutChangeEvent) => {
      metrics.current.viewport = event.nativeEvent.layout.height;
      update();
    },
    onContentSizeChange: (_width: number, height: number) => {
      metrics.current.content = height;
      update();
    },
    onHeadLayout: (event: LayoutChangeEvent) => {
      metrics.current.head = event.nativeEvent.layout.height;
      update();
    },
  }));

  return { label, ...handlers };
}

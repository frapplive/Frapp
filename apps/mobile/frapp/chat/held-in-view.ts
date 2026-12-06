import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
  type View,
} from "react-native";
import { space, timing } from "../theme";
import { SHORT_SHEET_SHARE } from "../ui/sheet";

/**
 * Keeping a held message in view above its press-and-hold sheet (#6990),
 * the new timeline's twin of legacy's `revealFor` (#5479): the sheet stands
 * over the list's foot without shrinking it, so a message low on the
 * screen can end up under it. Measured once the sheet has settled, as
 * legacy does, since where the row ends up depends on the sheet and the
 * closing keyboard both.
 */

/** Where something is drawn in the window, as `measureInWindow` gives it. */
export type Frame = { top: number; height: number };

/**
 * When the sheet and a closing keyboard have both come to rest, in ms: the
 * wait legacy's `SETTLE_MS` names.
 */
export const HELD_SETTLE_MS = timing.sheetSettle;

/** The gap kept between the held row and the sheet's top edge. */
export const HELD_CLEARANCE = space[2];

/**
 * How tall a room the list's foot needs while a message is held: as much
 * of the list as the sheet covers. Without it the newest messages could
 * never scroll above the sheet, since an inverted list's newest can't go
 * below offset 0.
 */
export function heldRoom(list: Frame, sheetTop: number): number {
  return Math.max(0, Math.round(list.top + list.height - sheetTop));
}

/**
 * How far the held row has to move up the screen to be in view, in points:
 * positive lifts it, negative brings it down, and 0 leaves it. The space it
 * can be seen in runs from the list's top to the sheet's top, less a small
 * gap. A row hidden under the sheet is lifted until its bottom clears it; a
 * row hidden past the top comes down until its top shows; a row too tall
 * for the space is brought in by its bottom edge, the end its sheet opens
 * from.
 */
export function heldLift(list: Frame, row: Frame, sheetTop: number): number {
  const top = list.top;
  const bottom = Math.min(list.top + list.height, sheetTop - HELD_CLEARANCE);
  const rowBottom = row.top + row.height;
  if (row.height > bottom - top) return Math.round(rowBottom - bottom);
  if (rowBottom > bottom) return Math.round(rowBottom - bottom);
  if (row.top < top) return Math.round(row.top - top);
  return 0;
}

/** What the hook scrolls: the timeline's list. */
type Scrollable = {
  scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
};

/**
 * The timeline's side of it: put `wrap` on the view holding the list,
 * `heldRow` on the held message's row, `onScroll` on the list, and `room`
 * as the height of the list's foot. While `heldId` is set the foot makes
 * room, and once the sheet settles the list is scrolled just far enough
 * for the row to clear it. The room goes when the sheet closes.
 */
export function useHeldInView(
  heldId: string | null,
  listRef: RefObject<Scrollable | null>,
) {
  const wrap = useRef<View>(null);
  const heldRow = useRef<View>(null);
  const offset = useRef(0);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );
  const { height: windowHeight } = useWindowDimensions();
  const sheetTop = windowHeight * (1 - SHORT_SHEET_SHARE);
  const [room, setRoom] = useState(0);
  if (!heldId && room !== 0) setRoom(0);
  useEffect(() => {
    if (!heldId) return;
    let live = true;
    void frameOf(wrap.current).then((list) => {
      if (live && list) setRoom(heldRoom(list, sheetTop));
    });
    const settle = setTimeout(() => {
      void Promise.all([frameOf(wrap.current), frameOf(heldRow.current)]).then(
        ([list, row]) => {
          if (!live || !list || !row) return;
          const lift = heldLift(list, row, sheetTop);
          if (lift === 0) return;
          // Inverted: the offset grows toward older messages, so a row
          // moves up the screen as the offset shrinks.
          listRef.current?.scrollToOffset({
            offset: Math.max(0, offset.current - lift),
            animated: true,
          });
        },
      );
    }, HELD_SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(settle);
    };
  }, [heldId, sheetTop, listRef]);
  return { wrap, heldRow, onScroll, room };
}

/** Where `view` is drawn in the window, or `null` where it can't say. */
function frameOf(view: View | null): Promise<Frame | null> {
  return new Promise((resolve) => {
    if (!view || typeof view.measureInWindow !== "function") {
      resolve(null);
      return;
    }
    view.measureInWindow((_x, top, _width, height) => resolve({ top, height }));
  });
}

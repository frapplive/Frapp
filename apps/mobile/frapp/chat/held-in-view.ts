import { type RefObject, useEffect, useRef, useState } from "react";
import { Keyboard, useWindowDimensions, type View } from "react-native";
import { space, timing } from "@repo/theme/phone";
import { useFloatingBarBottom } from "../ui/bar-foot";
import { SHORT_SHARE } from "../ui/bar-grown";

/**
 * Keeping a held message in view above its press-and-hold sheet (#6990),
 * the new timeline's twin of legacy's `revealFor` (#5479): the sheet stands
 * over the list's foot without shrinking it, so a message low on the
 * screen can end up under it. Measured once the sheet has settled, as
 * legacy does, since where the row ends up depends on the sheet and the
 * closing keyboard both. Legacy's own copy (`message-menu-room.tsx`) goes
 * with the cutover; the wait is shared already (`timing.sheetSettle`).
 */

/** Where something is drawn in the window, as `measureInWindow` gives it. */
export type Frame = { top: number; height: number };

/** What floating chrome covers of the list's ends (`ConversationRoom`). */
export type Chrome = { top: number; bottom: number };

/**
 * The part of the list that can be seen: the list runs under the glass
 * header and the composer (#7834), so its frame less what they cover.
 */
export function seenFrame(list: Frame, chrome: Chrome): Frame {
  return {
    top: list.top + chrome.top,
    height: Math.max(0, list.height - chrome.top - chrome.bottom),
  };
}

/**
 * A `scrollToIndex` placement made for the part of an inverted list that
 * can be seen (`seenFrame`), in the whole list's terms: `viewPosition` 1
 * lands under the header rather than behind it, 0 over the composer rather
 * than under it, and 0.5 in the middle of what shows (#7834).
 */
export function placeInSeen(
  placement: { viewPosition: number; viewOffset?: number },
  chrome: Chrome,
): { viewPosition: number; viewOffset: number } {
  return {
    ...placement,
    viewOffset:
      (placement.viewOffset ?? 0) +
      chrome.bottom -
      placement.viewPosition * (chrome.top + chrome.bottom),
  };
}

/**
 * The scroll offset that puts a drawn row where a placement (`placeInSeen`'s)
 * asks, on a list `listLength` long: `scrollToIndex`'s sum, except that a
 * row that can't come that far (one near the newest message, asked to the
 * top of the screen) leaves the list at the newest message. `scrollToIndex`
 * floors the sum at 0 before taking `viewOffset` off, so a negative one (a
 * placement under the header) carried the list past the newest message, and
 * the open on a few new messages put them under the composer by the
 * header's height. A positive one still takes the list below 0, as
 * `scrollToIndex` does: the held message's clearance over its sheet.
 * `row.start` is how far the row's cell starts from the list's foot,
 * padding included.
 */
export function placedOffset(
  row: { start: number; length: number },
  listLength: number,
  placement: { viewPosition: number; viewOffset?: number },
): number {
  const viewOffset = placement.viewOffset ?? 0;
  return Math.round(
    Math.max(
      row.start -
        placement.viewPosition * (listLength - row.length) -
        viewOffset,
      Math.min(0, -viewOffset),
    ),
  );
}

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
  const bottom = visibleBottom(list, sheetTop);
  const rowBottom = row.top + row.height;
  if (row.height > bottom - top) return Math.round(rowBottom - bottom);
  if (rowBottom > bottom) return Math.round(rowBottom - bottom);
  if (row.top < top) return Math.round(row.top - top);
  return 0;
}

/** Where the list can still be seen above the sheet, less the gap. */
function visibleBottom(list: Frame, sheetTop: number): number {
  return Math.min(list.top + list.height, sheetTop - HELD_CLEARANCE);
}

/**
 * Where `scrollToIndex` puts the held row to bring it in view, in the
 * inverted list's terms (`viewPosition` 0 is the list's foot, 1 its top),
 * or `null` when it already is: lifted, or too tall for the space, its
 * bottom edge stands just above the sheet; brought down, its top meets the
 * list's top.
 */
export function heldPlacement(
  list: Frame,
  row: Frame,
  sheetTop: number,
): { viewPosition: number; viewOffset?: number } | null {
  const lift = heldLift(list, row, sheetTop);
  const tall = row.height > visibleBottom(list, sheetTop) - list.top;
  if (lift > 0 || (tall && lift !== 0)) {
    return {
      viewPosition: 0,
      viewOffset: Math.round(
        list.top + list.height - visibleBottom(list, sheetTop),
      ),
    };
  }
  if (lift < 0) return { viewPosition: 1 };
  return null;
}

/**
 * The timeline's side of it: put `wrap` on the view holding the list,
 * `heldRow` on the held message's row, and `room` as the height of the
 * list's foot. As a message is held the keyboard closes, as the sheet
 * stands where it was (legacy's menu does the same). Once the sheet has
 * settled the list is measured, the foot makes room for what the sheet
 * covers, and the row is measured and, if the sheet hides it, `reveal`
 * scrolls it into view. The room goes when the sheet closes.
 */
export function useHeldInView(
  heldId: string | null,
  reveal: (
    messageId: string,
    placement: { viewPosition: number; viewOffset?: number },
  ) => void,
  /**
   * What the floating chrome covers, read when the list is measured: the
   * room and the placement are worked out on the part that can be seen.
   */
  chrome?: RefObject<Chrome>,
) {
  const wrap = useRef<View>(null);
  const heldRow = useRef<View>(null);
  const { height: windowHeight } = useWindowDimensions();
  const sheetTop = windowHeight * (1 - SHORT_SHARE) - useFloatingBarBottom();
  const [room, setRoom] = useState(0);
  if (!heldId && room !== 0) setRoom(0);
  const revealRef = useRef(reveal);
  useEffect(() => {
    revealRef.current = reveal;
  }, [reveal]);
  useEffect(() => {
    if (!heldId) return;
    let live = true;
    let drawn: ReturnType<typeof setTimeout> | null = null;
    Keyboard.dismiss();
    const settle = setTimeout(() => {
      const seen = (frame: Frame | null) =>
        frame && chrome ? seenFrame(frame, chrome.current) : frame;
      void frameOf(wrap.current).then((measured) => {
        const list = seen(measured);
        if (!live || !list) return;
        setRoom(heldRoom(list, sheetTop));
        // The row is measured once the room is drawn under it.
        drawn = setTimeout(() => {
          void Promise.all([
            frameOf(wrap.current),
            frameOf(heldRow.current),
          ]).then(([measured, row]) => {
            const now = seen(measured);
            if (!live || !now || !row) return;
            const placement = heldPlacement(now, row, sheetTop);
            if (placement) revealRef.current(heldId, placement);
          });
        }, 0);
      });
    }, HELD_SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(settle);
      if (drawn !== null) clearTimeout(drawn);
    };
  }, [heldId, sheetTop, chrome]);
  return { wrap, heldRow, room };
}

/** Where `view` is drawn in the window, or `null` where it can't say. */
export function frameOf(view: View | null): Promise<Frame | null> {
  return new Promise((resolve) => {
    if (!view || typeof view.measureInWindow !== "function") {
      resolve(null);
      return;
    }
    view.measureInWindow((_x, top, _width, height) => resolve({ top, height }));
  });
}

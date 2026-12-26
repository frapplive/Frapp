import type { View } from "react-native";

/*
 * Where a conversation's list and its rows are on the screen: what is seen of
 * the list between the chrome that floats over its ends, and where a jump
 * puts a row in it.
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
 * `scrollToIndex` does.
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

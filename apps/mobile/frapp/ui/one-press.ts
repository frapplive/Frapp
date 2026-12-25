import { createContext, useContext, useState } from "react";

/** About how long one page takes to give way to the next (ms). */
const PAGE_MOVES = 400;

/**
 * One press at a time: Back and the button stay under the thumb while the
 * page changes, so the second tap of a double would be the next page's.
 */
export function oneAtATime() {
  let last = -Infinity;
  return <Args extends unknown[]>(press: (...args: Args) => void) =>
    (...args: Args) => {
      const now = Date.now();
      if (now - last < PAGE_MOVES) return;
      last = now;
      press(...args);
    };
}

/**
 * The app's one of it (`FrappUi`). Back is in the same place on every page,
 * and in what opens over one, so the second tap is often another bar's: the
 * conversation under a photo that just closed, the list under a thread.
 */
export const OnePressContext = createContext<ReturnType<
  typeof oneAtATime
> | null>(null);

/** The app's one press at a time, or this part's own, outside `FrappUi`. */
export function useOnePress() {
  const app = useContext(OnePressContext);
  const [own] = useState(oneAtATime);
  return app ?? own;
}

/**
 * For a button that takes another's place under the thumb: the mic where Send
 * was, Back where dictation's X was. `start` as the first is pressed; until
 * it has `settled`, a press on the second is the rest of a double tap on it.
 */
export function useSettle() {
  const [settle] = useState(() => {
    let started = -Infinity;
    return {
      start: () => {
        started = Date.now();
      },
      settled: () => Date.now() - started >= PAGE_MOVES,
    };
  });
  return settle;
}

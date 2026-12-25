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

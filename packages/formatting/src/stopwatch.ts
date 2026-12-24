/**
 * Protected cluster 1 — stopwatch / timer padding.
 *
 * This formats **elapsed seconds**, not an instant and not a duration in
 * minutes. Folding it into either's formatter changes the on-screen clock.
 */

/**
 * Seconds as a stopwatch: `1:24:36` past the hour, `4:12` below it.
 *
 * Drops the hour segment below an hour rather than padding a meaningless zero.
 * Clamps negatives and floors partial seconds.
 */
export function formatTimer(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

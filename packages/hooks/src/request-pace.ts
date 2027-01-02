/**
 * Keeps requests under a limit the API counts by the minute: `burst` go as
 * fast as they come, then one every `gapMs`. Whoever shares a pace shares
 * the limit.
 */
export function requestPace({
  burst,
  gapMs,
}: {
  burst: number;
  gapMs: number;
}) {
  /** When the next would go had none gone in a burst. */
  let due = 0;
  return {
    /** How long until one may go: 0 or less when it may now. */
    waitMs: (): number =>
      // Not the clock on the wall, which a member can set back.
      due - (burst - 1) * gapMs - performance.now(),
    /** One is going. */
    count: (): void => {
      due = Math.max(due, performance.now()) + gapMs;
    },
  };
}

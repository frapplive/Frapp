/**
 * Something on its way to the conversation it was picked for: a forward, a
 * card or a link. The picker asks only where, and the conversation opens with
 * it waiting in its box. Nothing is sent without Send there.
 *
 * One at a time, in memory, never written to the device. A conversation that
 * is already on screen takes it at once: on the web two can be, or one beside
 * the page the press was on. Otherwise it waits for the one that opens next,
 * and any other opening lets it go, so it can't turn up later in a box the
 * member didn't pick.
 */
export function stagedFor<What>() {
  type Receive = (what: What) => void;
  let staged: { channelId: string; what: What } | null = null;
  const boxes = new Map<string, Receive>();

  /** What waits for `channelId`, handed over once. Anything else is dropped. */
  const take = (channelId: string): What | null => {
    const waiting = staged;
    staged = null;
    return waiting?.channelId === channelId ? waiting.what : null;
  };
  return {
    take,
    /** Hands it to `channelId`'s open box, or holds it until that opens. */
    stage: (channelId: string, what: What): void => {
      const receive = boxes.get(channelId);
      staged = receive ? null : { channelId, what };
      receive?.(what);
    },
    /**
     * Takes what is sent to `channelId`, now and while its box is open.
     * Returns what to call as the box goes.
     */
    receive: (channelId: string, receive: Receive): (() => void) => {
      boxes.set(channelId, receive);
      const waiting = take(channelId);
      if (waiting !== null) receive(waiting);
      return () => {
        if (boxes.get(channelId) === receive) boxes.delete(channelId);
      };
    },
  };
}

import { useEffect, useRef } from "react";

/**
 * A jump asked for from a screen pushed over a conversation (#6993): a pin
 * or a search hit in the same conversation. Web's panes sit beside the
 * conversation and call its `jumpTo`; on the phone they are screens of
 * their own over it, so the ask is left here, the pushed screen goes back,
 * and the conversation, still mounted under it, takes the ask and jumps.
 *
 * One ask at a time: a newer one replaces any the conversation hasn't taken.
 * An ask for another conversation waits for that one; nothing takes it from
 * this one. Only the conversation in front takes it, so it waits for the
 * back to land: the stack can hold the same conversation twice (a search
 * hit in another conversation, then one back in the first), and the copy
 * under the other screens must never take an ask meant for the one the
 * member is going back to.
 */
type JumpAsk = { channelId: string; messageId: string };

let pending: JumpAsk | null = null;
const listeners = new Set<() => void>();

/** Asks the conversation `channelId` to go to `messageId`. */
export function requestJump(channelId: string, messageId: string): void {
  pending = { channelId, messageId };
  for (const listener of listeners) listener();
}

/** Takes the ask waiting for `channelId`, if there is one. */
function takeJump(channelId: string): string | null {
  if (pending?.channelId !== channelId) return null;
  const { messageId } = pending;
  pending = null;
  return messageId;
}

/**
 * Hands each ask for `channelId` to `jumpTo`, once, while `focused`: one left
 * before the conversation came to the front, and each one after.
 */
export function useJumpRequests(
  channelId: string,
  jumpTo: (messageId: string) => void,
  focused: boolean,
): void {
  const jumpRef = useRef(jumpTo);
  useEffect(() => {
    jumpRef.current = jumpTo;
  }, [jumpTo]);
  useEffect(() => {
    if (!focused) return;
    const take = () => {
      const messageId = takeJump(channelId);
      if (messageId) jumpRef.current(messageId);
    };
    take();
    listeners.add(take);
    return () => {
      listeners.delete(take);
    };
  }, [channelId, focused]);
}

/** For specs: forget any ask left waiting. */
export function resetJumpRequests(): void {
  pending = null;
}

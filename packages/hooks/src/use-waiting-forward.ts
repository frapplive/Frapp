import { useCallback, useEffect, useRef } from "react";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import {
  forwardTargetLine,
  forwardTargetNamesAuthor,
  type ForwardTarget,
} from "@repo/chat-core/forward";
import { takeStagedForward } from "@repo/chat-core/staged-forward";
import { resolveAuthorLabel, type NameResolver } from "./display-names";
import { FORWARD_UNAVAILABLE_BODY } from "./forward-destinations";
import type { SaysToasts } from "./use-failure-line";

/**
 * A forward's stop in one conversation's composer, on web and the phone
 * (#6524, #7028). The picker asks only where; the message then waits in that
 * conversation's box. One staged for this conversation (`staged-forward`) is
 * taken as it comes to the front, and the answer puts one picked for here in
 * the box at once. Going to another conversation is each app's.
 */
export function useWaitingForward(input: {
  channelId: string;
  /**
   * The conversation has a composer for the message to wait in. The picker
   * offers what `can_post` doesn't refuse; where the two differ it says so
   * rather than dropping the message unseen.
   */
  canWait: boolean;
  /** The screen in front; on the phone one can stay mounted underneath. */
  inFront: boolean;
  nameFor: NameResolver;
  setTarget: (target: ComposerTarget) => void;
  errorToast: SaysToasts["errorToast"];
}): (waiting: ForwardTarget) => void {
  const { channelId, inFront } = input;
  const latest = useRef<(waiting: ForwardTarget) => void>(() => undefined);
  useEffect(() => {
    latest.current = (waiting) => {
      if (!input.canWait) {
        input.errorToast({ line: FORWARD_UNAVAILABLE_BODY });
        return;
      }
      const { sender_id, author_name } = waiting.preview;
      input.setTarget({
        kind: "forward",
        messageId: waiting.messageId,
        // A copy the member's block list hides isn't named either.
        name: forwardTargetNamesAuthor(waiting)
          ? resolveAuthorLabel({ sender_id, author_name }, input.nameFor, null)
          : null,
        text: forwardTargetLine(waiting),
      });
    };
  });
  // Taken in an effect, once: the names are read as it arrives. Taking lets
  // go of one staged for any other conversation.
  useEffect(() => {
    if (!inFront) return;
    const waiting = takeStagedForward(channelId);
    if (waiting) latest.current(waiting);
  }, [channelId, inFront]);
  return useCallback((waiting) => latest.current(waiting), []);
}

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import {
  forwardTargetLine,
  forwardTargetNamesAuthor,
  type ForwardTarget,
} from "@repo/chat-core/forward";
import {
  stageForward,
  takeStagedForward,
} from "@repo/chat-core/staged-forward";
import {
  takeStagedMinutes,
  type StagedMinutes,
} from "@repo/chat-core/staged-minutes";
import { resolveAuthorLabel, useMemberDisplayNames } from "@repo/hooks";
import { useChannelPass } from "@repo/hooks/channel-pass";
import {
  FORWARD_DONE_ANNOUNCEMENT,
  FORWARD_UNAVAILABLE_BODY,
  type ForwardDestination,
} from "@repo/hooks/forward-destinations";
import {
  COMPOSER_WORDS,
  MINUTES_CARD_WORDS,
  type MentionPick,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { asRoute } from "@/lib/href";
import { channelPath } from "../shell/places";
import { toast } from "../ui/toast";
import type { ComposerTarget } from "@repo/chat-core/composer-target";

/**
 * Forward in one conversation on the phone (#7028; web's `conversation.tsx`,
 * #6524; `spec/behavior/chat/README.md` § Forward). The picker asks only
 * where, and the message then waits above that conversation's composer.
 * Picked for another conversation, it is held for the moment it takes to
 * open (`staged-forward`) and that conversation is pushed; its screen takes
 * it as it comes to the front. Going back from it forwards nothing: the
 * strip goes with its screen, and a forward the pushed screen never took (a
 * conversation that didn't load) is let go as this one comes back to the
 * front, since the phone keeps it mounted underneath, where web's leaves.
 *
 * A forward has no outbox: Send posts it, the row joins the timeline at
 * once (the Realtime echo merges by id, so it never doubles), and a toast
 * says Forwarded. Offline it is held with a line saying so. One that fails
 * rejects, so the composer keeps the message and the note waiting; Send
 * again reuses its idempotency key until the note changes.
 *
 * Posted minutes sent here from the event page's Send to a channel (#7285)
 * wait in the same strip, taken the same way (`staged-minutes`): one thing
 * waits at a time, so minutes and a forward replace each other. Their Send
 * is `useSendMinutesHere`'s.
 */
export function useForward({
  channelId,
  focused,
  canWait,
  onLanded,
}: {
  channelId: string;
  /** The conversation is the screen in front (`useIsFocused`). */
  focused: boolean;
  /**
   * The conversation has a composer for the message to wait above. The
   * picker offers what `can_post` doesn't refuse; where the two differ it
   * says so rather than dropping the message unseen.
   */
  canWait: boolean;
  /** The forward is in the timeline: take the list to it. */
  onLanded: () => void;
}): {
  /** The message, or the minutes, waiting above the composer, or `null`. */
  target: ComposerTarget | null;
  /** Its remove: nothing is forwarded or sent. */
  cancel: () => void;
  /** A message's sheet picked where it goes (`useMessageActions`). */
  forwardTo: (waiting: ForwardTarget, destination: ForwardDestination) => void;
  /** The composer's Send while one waits. */
  send: (
    messageId: string,
    note: string,
    mentionPicks: MentionPick[],
  ) => Promise<void>;
  /** Why Send waits (offline), or `null`. */
  hold: string | null;
} {
  const router = useRouter();
  const { isOffline } = useConnection();
  const { nameFor } = useMemberDisplayNames();
  const [target, setTarget] = useState<ComposerTarget | null>(null);

  const waitToForward = (waiting: ForwardTarget) => {
    if (!canWait) {
      toast({ line: FORWARD_UNAVAILABLE_BODY });
      return;
    }
    const { sender_id, author_name } = waiting.preview;
    setTarget({
      kind: "forward",
      messageId: waiting.messageId,
      // A copy the member's block list hides isn't named either.
      name: forwardTargetNamesAuthor(waiting)
        ? resolveAuthorLabel({ sender_id, author_name }, nameFor, null)
        : null,
      text: forwardTargetLine(waiting),
    });
  };
  const waitToSendMinutes = (minutes: StagedMinutes) => {
    if (!canWait) {
      toast({ line: MINUTES_CARD_WORDS.unavailable });
      return;
    }
    setTarget({ kind: "minutes", ...minutes });
  };
  // Taken in an effect, once, each time this conversation comes to the
  // front: the names are read as it arrives. Taking lets go of one staged
  // for any other conversation.
  const wait = useRef(waitToForward);
  const waitMinutes = useRef(waitToSendMinutes);
  useEffect(() => {
    wait.current = waitToForward;
    waitMinutes.current = waitToSendMinutes;
  });
  useEffect(() => {
    if (!focused) return;
    const waiting = takeStagedForward(channelId);
    if (waiting) wait.current(waiting);
    const minutes = takeStagedMinutes(channelId);
    if (minutes) waitMinutes.current(minutes);
  }, [channelId, focused]);

  const forwardTo = useCallback(
    (waiting: ForwardTarget, destination: ForwardDestination) => {
      if (destination.id === channelId) {
        wait.current(waiting);
        return;
      }
      stageForward(destination.id, waiting);
      router.push(channelPath(destination.id));
    },
    [channelId, router],
  );

  // One key per forward as written, the row into the timeline at once
  // (`useChannelPass`).
  const forward = useChannelPass(channelId).forward;
  const send = useCallback(
    async (messageId: string, note: string, mentionPicks: MentionPick[]) => {
      await forward(messageId, note, mentionPicks);
      onLanded();
      // The strip going is all a screen reader would otherwise get.
      toast({ line: FORWARD_DONE_ANNOUNCEMENT });
    },
    [forward, onLanded],
  );

  return {
    target,
    cancel: useCallback(() => setTarget(null), []),
    forwardTo,
    send,
    hold:
      isOffline && target
        ? target.kind === "minutes"
          ? MINUTES_CARD_WORDS.offline
          : COMPOSER_WORDS.forwardOffline
        : null,
  };
}

/**
 * Forward from a thread (#7667), as web's thread pane forwards: the picker
 * asks only where, and the message then waits above that conversation's
 * composer, never the thread's (a thread's reply carries no forward). The
 * thread is pushed over its own channel (`threadPath`), so picking that
 * channel goes back to it, and the channel takes the forward as it comes
 * to the front (`useForward`), as web's narrow window gives the middle
 * back. Any other conversation is pushed over the thread and takes it the
 * same way.
 */
export function useForwardFromThread(
  channelId: string,
): (waiting: ForwardTarget, destination: ForwardDestination) => void {
  const router = useRouter();
  return useCallback(
    (waiting: ForwardTarget, destination: ForwardDestination) => {
      stageForward(destination.id, waiting);
      if (destination.id !== channelId) {
        router.push(channelPath(destination.id));
      } else {
        // Down to the channel where it is under the thread; where the thread
        // came from somewhere else (a notification, the Threads list) or
        // from nothing, the channel takes the thread's place. A plain back
        // would land on that other place and leave the forward unseen.
        router.dismissTo(asRoute(channelPath(channelId)));
      }
    },
    [channelId, router],
  );
}

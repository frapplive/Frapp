import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { mergeServerRow } from "@repo/chat-core/cache";
import {
  forwardSendKey,
  forwardTargetLine,
  forwardTargetNamesAuthor,
  type ForwardSendKey,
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
import {
  chatMessagesKey,
  type ChannelCache,
  type RawChatMessage,
} from "@repo/chat-core/types";
import {
  resolveAuthorLabel,
  useForwardMessage,
  useMemberDisplayNames,
} from "@repo/hooks";
import {
  FORWARD_DONE_ANNOUNCEMENT,
  FORWARD_UNAVAILABLE_BODY,
  type ForwardDestination,
} from "@repo/hooks/forward-destinations";
import { COMPOSER_WORDS, type MentionPick } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { channelPath } from "../shell/places";
import { toast } from "../ui/toast";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { MINUTES_SEND_WORDS } from "./minutes-send";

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
  const queryClient = useQueryClient();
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
      toast({ line: MINUTES_SEND_WORDS.unavailable });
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

  // One key per forward as written, so Send again after a lost answer finds
  // the forward already made rather than posting a second.
  const forwardSend = useForwardMessage().mutateAsync;
  const key = useRef<ForwardSendKey | null>(null);
  const send = useCallback(
    async (messageId: string, note: string, mentionPicks: MentionPick[]) => {
      key.current = forwardSendKey(key.current, messageId, note);
      const row = await forwardSend({
        messageId,
        channelId,
        content: note,
        mentionPicks,
        clientMessageId: key.current.key,
      });
      key.current = null;
      queryClient.setQueryData<ChannelCache>(
        chatMessagesKey(channelId),
        (cache) =>
          cache
            ? mergeServerRow(cache, row as unknown as RawChatMessage)
            : cache,
      );
      onLanded();
      // The strip going is all a screen reader would otherwise get.
      toast({ line: FORWARD_DONE_ANNOUNCEMENT });
    },
    [forwardSend, channelId, queryClient, onLanded],
  );

  return {
    target,
    cancel: useCallback(() => setTarget(null), []),
    forwardTo,
    send,
    hold:
      isOffline && target
        ? target.kind === "minutes"
          ? MINUTES_SEND_WORDS.offline
          : COMPOSER_WORDS.forwardOffline
        : null,
  };
}

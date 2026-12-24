import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ComposerTarget,
  editTargetFor,
  replyTarget,
} from "@repo/chat-core/composer-target";
import type { ChatMessage } from "@repo/chat-core/types";
import { resolveAuthorLabel, useAskPostInComposer } from "@repo/hooks";
import type { AskPostStage } from "@repo/hooks/ask-channel-turns";
import type { NameResolver } from "@repo/hooks/display-names";
import { failureLine } from "@repo/hooks/error-copy";
import { COMPOSER_WORDS, NO_DRAFT_PICKS } from "@repo/validation";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import { errorToast } from "../ui/toast";
import type { RowKit } from "./message-row";

type Reply = Extract<ComposerTarget, { kind: "reply" }>;

/**
 * What waits in this conversation's composer: a reply or an edit (#6990), a
 * forward (#7028), or a Frapp answer to post here (#7370). One slot, so
 * starting one is what gives up another.
 *
 * A card from the plus isn't in it: it waits underneath
 * (`useComposerCard`), and shows again once the slot is empty.
 */
export function useComposerTarget({
  chat,
  stage,
  nameFor,
  authorOf,
}: {
  chat: Pick<
    ReturnType<typeof useChatChannel>,
    "messages" | "send" | "setDraft" | "setDraftPicks"
  >;
  /** The conversation's "Post for everyone here". */
  stage: AskPostStage;
  nameFor: NameResolver;
  authorOf: RowKit["authorOf"];
}) {
  const { messages, send, setDraft, setDraftPicks } = chat;
  const [target, setTarget] = useState<ComposerTarget | null>(null);
  const { askPost, cancel: cancelAskPost } = useAskPostInComposer({
    stage,
    target,
    setTarget,
    // Its own message: no photo the box hid goes with it, and the box
    // empties (`clearDraft`) only once the answer has posted.
    sendNote: (note, mentionPicks) =>
      void send(note, { mentionPicks, keepDraft: true }).catch(
        (error: unknown) =>
          errorToast({ line: failureLine(error, COMPOSER_WORDS.sendFailed) }),
      ),
    clearDraft: () => {
      setDraft("");
      setDraftPicks(() => NO_DRAFT_PICKS);
    },
  });

  /**
   * Puts `next` in the box in place of what waits. An answer still being
   * checked is given up too, so it can't take the box back.
   */
  const replace = useCallback(
    (next: ComposerTarget) => {
      cancelAskPost();
      setTarget(next);
    },
    [cancelAskPost],
  );
  const startReply = useCallback(
    (message: ChatMessage) =>
      replace(
        replyTarget(
          message,
          resolveAuthorLabel(message, nameFor, null),
          authorOf(message),
        ),
      ),
    [replace, nameFor, authorOf],
  );
  const startEdit = useCallback(
    (message: ChatMessage) => replace(editTargetFor(message)),
    [replace],
  );

  // A reply or an edit goes when its message is deleted underneath it: only
  // that one, since an answer can arrive in the same draw.
  if (
    (target?.kind === "reply" || target?.kind === "edit") &&
    messages.some(
      (message) => message.id === target.messageId && message.is_deleted,
    )
  ) {
    setTarget((waiting) => (waiting === target ? null : waiting));
  }

  // Read at a press, which can come before the next draw.
  const now = useRef(target);
  useEffect(() => {
    now.current = target;
  }, [target]);
  // The reply on its way out, so a second press before the draw takes
  // nothing.
  const taken = useRef<Reply | null>(null);
  /** The reply a send carries (#8205), out of the box as it goes. */
  const takeReply = useCallback((): Reply | null => {
    const waiting = now.current;
    if (waiting?.kind !== "reply" || waiting === taken.current) return null;
    taken.current = waiting;
    setTarget(null);
    return waiting;
  }, []);
  /** Puts back the reply of a send that couldn't queue, if nothing waits. */
  const giveBack = useCallback((reply: Reply) => {
    taken.current = null;
    setTarget((waiting) => waiting ?? reply);
  }, []);
  const isWaiting = useCallback(() => now.current !== null, []);

  // A forward or an edit on its way stays until its answer. The screen
  // offers no Reply, Edit or Forward meanwhile (`isOut`), so a remove never
  // looks like a cancel the request didn't hear.
  const [out, setOut] = useState(0);
  const whileOut = useCallback(<T>(work: Promise<T>) => {
    setOut((count) => count + 1);
    return work.finally(() => setOut((count) => count - 1));
  }, []);

  return {
    target,
    askPost,
    replace,
    startReply,
    startEdit,
    takeReply,
    giveBack,
    isWaiting,
    /** Something in the box is on its way. */
    isOut: out > 0,
    whileOut,
    /** Its remove: nothing is sent. */
    cancel: useCallback(
      () => (now.current?.kind === "ask" ? cancelAskPost() : setTarget(null)),
      [cancelAskPost],
    ),
  };
}

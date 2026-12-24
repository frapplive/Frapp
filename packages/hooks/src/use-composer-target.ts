import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ComposerTarget,
  editTargetFor,
  replyTarget,
  targetDeleted,
} from "@repo/chat-core/composer-target";
import type { ChatMessage } from "@repo/chat-core/types";
import { COMPOSER_WORDS, type MentionPick } from "@repo/validation";
import { type AskPostStage, useAskPostInComposer } from "./ask-channel-turns";
import { type NameResolver, resolveAuthorLabel } from "./display-names";
import { failureLine } from "./error-copy";
import type { SaysToasts } from "./use-failure-line";

type Reply = Extract<ComposerTarget, { kind: "reply" }>;

/**
 * What waits in one conversation's composer, on web and the phone: a reply or
 * an edit (#6990), a forward (#7028), or a Frapp answer to post here (#7370).
 * One slot, so starting one is what gives up another.
 *
 * A card from the plus isn't in it: it waits underneath
 * (`useComposerCard`), and shows again once the slot is empty.
 */
export function useComposerTarget({
  messages,
  send,
  clearDraft,
  stage,
  nameFor,
  authorOf,
  errorToast,
}: {
  messages: readonly ChatMessage[];
  /** The conversation's send, for a note that follows a posted answer. */
  send: (
    note: string,
    options: { mentionPicks: MentionPick[]; keepDraft: true },
  ) => Promise<unknown>;
  /** Empties the draft and its picks. */
  clearDraft: () => void;
  /** The conversation's "Post for everyone here". */
  stage: AskPostStage;
  nameFor: NameResolver;
  /** The row kit's: what a row draws its author with. */
  authorOf: (message: ChatMessage) => Parameters<typeof replyTarget>[2];
  errorToast: SaysToasts["errorToast"];
}) {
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
    clearDraft,
  });

  /**
   * Puts `next` in the box in place of what waits. An answer still being
   * checked is given up too, so it can't take the box back. One already
   * being posted can't be called back: it finishes, and its note follows it.
   */
  const posting = stage.flow.stage === "posting";
  const replace = useCallback(
    (next: ComposerTarget) => {
      if (!posting) cancelAskPost();
      setTarget(next);
    },
    [cancelAskPost, posting],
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
  if (targetDeleted(target, messages)) {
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

  // A forward or an edit on its way stays until its answer. The phone
  // offers no Reply, Edit or Forward meanwhile (`isOut`), so a remove never
  // looks like a cancel the request didn't hear. Web's composer holds the
  // quote itself.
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

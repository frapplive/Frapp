import { useCallback, useEffect, useRef } from "react";
import {
  sendFirstMessage,
  takeFirstMessage,
} from "@repo/chat-core/first-message";
import { draftWithWords } from "@repo/chat-core/staged-words";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  COMPOSER_CARD_WORDS,
  draftWithMention,
  mentionPickLabel,
  withMentionPick,
  type DraftPicks,
} from "@repo/validation";
import type { SaysToasts, Tell } from "./use-failure-line";
import { useStagedWords } from "./use-staged-words";

/**
 * What reaches an open conversation's box from outside it, on web and the
 * phone, and Mention from a message's menu:
 *
 * - The words New message was sent with: this conversation's first send, or
 *   its next, through the same outbox as any other. They weren't written in
 *   this box, so a draft waiting in it is left alone. Taken once the member
 *   can send (`canSend`), and only by who wrote them. If they can't be queued
 *   they stay New message's kept draft, and go into this box too when it is
 *   empty (`sendFirstMessage`, #7064). Where nobody has answered the texts
 *   sent already, they go after what is written in the box, unsent.
 * - A link sent here from a Frapp Intelligence answer, after whatever is
 *   written (`useStagedWords`, #8555), once the saved draft is in the box and
 *   the conversation is the one on screen (`wordsReady`).
 *
 * Answers Mention (#7590): `@Name ` at the end of the draft, with the member
 * as its pick, the body the `@` list would have written. It reads the draft
 * when it is picked, so typing never makes a new one.
 */
export function useConversationDraft(input: {
  channelId: string;
  viewerId: string | null;
  canPost: boolean;
  canSend: boolean;
  wordsReady: boolean;
  chat: {
    draft: string;
    draftPicks: DraftPicks;
    send: Parameters<typeof sendFirstMessage>[1]["send"];
    setDraft: (draft: string) => void;
  };
  setDraftPicks: (picks: DraftPicks) => void;
  /** Says where a first message that couldn't be queued went. */
  tellFirstMessage: Tell;
  toast: SaysToasts["toast"];
}): (message: ChatMessage, name: string) => void {
  const { channelId, viewerId, canPost, canSend, wordsReady, toast } = input;
  const { send, setDraft } = input.chat;
  const now = useRef(input);
  useEffect(() => {
    now.current = input;
  });

  useEffect(() => {
    if (!canSend) return;
    const first = takeFirstMessage(channelId, viewerId);
    if (!first) return;
    void sendFirstMessage(first, {
      send,
      composerEmpty: () => !now.current.chat.draft.trim(),
      putInComposer: setDraft,
      toast: (line) => now.current.tellFirstMessage(line),
    });
  }, [channelId, canSend, viewerId, send, setDraft]);

  useEffect(() => {
    if (!wordsReady) return;
    const waits = takeFirstMessage(channelId, viewerId, { held: true });
    if (!waits) return;
    setDraft(draftWithWords(now.current.chat.draft, waits.text));
    waits.sent();
  }, [channelId, wordsReady, viewerId, setDraft]);

  useStagedWords(channelId, wordsReady, {
    canPost,
    draft: () => now.current.chat.draft,
    setDraft,
    refuse: () => toast({ line: COMPOSER_CARD_WORDS.unavailable }),
  });

  return useCallback((message: ChatMessage, name: string) => {
    const { chat, setDraftPicks } = now.current;
    const next = draftWithMention(chat.draft, name);
    if (next === null || !message.sender_id) return;
    chat.setDraft(next);
    setDraftPicks({
      ...chat.draftPicks,
      people: withMentionPick(chat.draftPicks.people, {
        user_id: message.sender_id,
        label: mentionPickLabel(name),
      }),
    });
  }, []);
}

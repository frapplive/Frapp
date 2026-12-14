"use client";

import { useMemo } from "react";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useAuthorAvatars,
  useChannels,
  useChapterRoster,
  useHanukkahCandles,
  useHolidayFlair,
  useMemberDisplayNames,
  useMentionRoles,
} from "@repo/hooks";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import { replyQuote } from "@repo/hooks/chat-row-facts";
import { chatRowPeople, mentionTargets } from "@repo/hooks/chat-row-people";
import type { RowKit } from "./row-kit";

/** Frapp's crest, on a post the system wrote (the chapter's own, #6133). */
export const SYSTEM_AVATAR_SRC = "/brand/system-avatar.png";
const systemAvatar = () => SYSTEM_AVATAR_SRC;

/**
 * Who wrote each row of one conversation and what its people open, made
 * once by the conversation and handed to a thread beside it. The people
 * themselves are the phone's too (`chatRowPeople`, #7602): the sender's
 * name, face, initials' tint and role colour (#7189), a person's face by id
 * (who answered a thread), whose profile the name and face open (#3726) and
 * who a chip names, and the Holiday season's flair (#6919), as the phone's
 * reads it. Web's own: a forwarded copy and a reply's quote read against
 * this conversation's block list.
 */
export function useRowPeople(input: {
  channelId: string;
  messages: readonly ChatMessage[];
  blockState: BlockState;
  viewerId: string | null;
}): Pick<
  RowKit,
  "authorOf" | "nameOf" | "faceOf" | "mentionedIn" | "forwardOf" | "flair"
> & {
  quoteFor: NonNullable<RowKit["quoteFor"]>;
} {
  const { channelId, messages, blockState, viewerId } = input;
  const {
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    isPending: namesPending,
  } = useMemberDisplayNames();
  // Not until the chapter's names have loaded, as in today's chat: a hat
  // beside a name that is about to change belongs to nobody (#6149).
  const flairOn = useHolidayFlair() && !namesPending;
  const candles = useHanukkahCandles();
  const imported = useAuthorAvatars(channelId, messages as ChatMessage[]).data;
  const channels = useChannels().data;
  return useMemo(() => {
    const { forwardOf, authorOf, ...people } = chatRowPeople({
      nameFor,
      avatarFor,
      avatarTintFor,
      roleColorFor,
      imported,
      channels,
      viewerId,
      systemAvatar,
    });
    return {
      ...people,
      authorOf: (message: ChatMessage) => ({
        ...authorOf(message),
        // A post the system wrote gets no flair, as in today's chat.
        flair: message.sender_id !== SYSTEM_SENDER_ID,
      }),
      flair: { on: flairOn, candles },
      forwardOf: (message: ChatMessage) => forwardOf(message, blockState),
      quoteFor: (parent: ChatMessage) =>
        replyQuote(parent, nameFor, blockState, viewerId),
    };
  }, [
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    flairOn,
    candles,
    imported,
    channels,
    blockState,
    viewerId,
  ]);
}

/**
 * Who a conversation's `@` words could have addressed (`mentionTargets`),
 * for the provider around its rows. The roster is the read
 * `useMemberDisplayNames` already makes.
 */
export function useMentionTargets() {
  const members = useChapterRoster().data;
  const roles = useMentionRoles().data;
  return useMemo(() => mentionTargets(members, roles), [members, roles]);
}

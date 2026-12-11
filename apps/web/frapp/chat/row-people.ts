"use client";

import { useMemo } from "react";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useAuthorAvatars,
  useChannels,
  useChapterRoster,
  useMemberDisplayNames,
  useMentionRoles,
} from "@repo/hooks";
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
 * who a chip names. Web's own: a forwarded copy and a reply's quote read
 * against this conversation's block list.
 */
export function useRowPeople(input: {
  channelId: string;
  messages: readonly ChatMessage[];
  /** The loaded messages by id, for a reply's quote. */
  byId: ReadonlyMap<string, ChatMessage>;
  blockState: BlockState;
  viewerId: string | null;
}): Pick<
  RowKit,
  "authorOf" | "nameOf" | "faceOf" | "mentionedIn" | "forwardOf" | "quoteOf"
> {
  const { channelId, messages, byId, blockState, viewerId } = input;
  const { nameFor, avatarFor, avatarTintFor, roleColorFor } =
    useMemberDisplayNames();
  const imported = useAuthorAvatars(channelId, messages as ChatMessage[]).data;
  const channels = useChannels().data;
  return useMemo(() => {
    const { forwardOf, ...people } = chatRowPeople({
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
      forwardOf: (message: ChatMessage) => forwardOf(message, blockState),
      quoteOf: (message: ChatMessage) => {
        const parent = message.reply_to_id
          ? byId.get(message.reply_to_id)
          : undefined;
        return parent
          ? replyQuote(parent, nameFor, blockState, viewerId)
          : null;
      },
    };
  }, [
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    imported,
    channels,
    byId,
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

"use client";

import { useMemo } from "react";
import { hiddenForwardedText, type BlockState } from "@repo/chat-core/blocks";
import {
  authorProfileUserId,
  mentionedUserId,
} from "@repo/chat-core/profile-targets";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useAuthorAvatars,
  useChannels,
  useMemberDisplayNames,
} from "@repo/hooks";
import { isDirectChannel, SYSTEM_SENDER_ID } from "@repo/validation";
import type { RowKit } from "./row-kit";

/** Frapp's crest, on a post the system wrote (the chapter's own, #6133). */
export const SYSTEM_AVATAR_SRC = "/brand/system-avatar.png";

/**
 * Who wrote each row of one conversation and what its people open, made
 * once by the conversation and handed to a thread beside it, as the phone's
 * `useRowPeople` is: the sender's name, face (Frapp's crest on its own
 * posts, an imported author's own picture, #1231), initials' tint and role
 * colour (#7189), whose profile the name and face open (#3726), who a chip
 * names, and a forwarded copy's author and channel (#4864).
 */
export function useRowPeople(input: {
  channelId: string;
  messages: readonly ChatMessage[];
  blockState: BlockState;
  viewerId: string | null;
}): Pick<RowKit, "authorOf" | "nameOf" | "mentionedIn" | "forwardOf"> {
  const { channelId, messages, blockState, viewerId } = input;
  const { nameFor, avatarFor, avatarTintFor, roleColorFor } =
    useMemberDisplayNames();
  const imported = useAuthorAvatars(channelId, messages as ChatMessage[]).data;
  const channels = useChannels().data;
  return useMemo(() => {
    // `null` for someone the roster doesn't list: no one to open.
    const listed = nameFor;
    const nameOf = (userId: string) =>
      resolveAuthorLabel({ sender_id: userId }, nameFor, null);
    const channelName = (id: string | null) => {
      if (!id || !Array.isArray(channels)) return null;
      const channel = (
        channels as ReadonlyArray<{ id?: string; name?: string; type?: string }>
      ).find((row) => row.id === id);
      return channel?.name && !isDirectChannel({ type: channel.type ?? "" })
        ? channel.name
        : null;
    };
    return {
      authorOf: (message: ChatMessage) => ({
        name: resolveAuthorLabel(message, nameFor, null),
        src:
          message.sender_id === SYSTEM_SENDER_ID
            ? SYSTEM_AVATAR_SRC
            : resolveAuthorAvatar(message, avatarFor, imported),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
        roleColor: message.sender_id ? roleColorFor(message.sender_id) : null,
        profileId: authorProfileUserId(message, listed),
      }),
      nameOf,
      mentionedIn: (message: ChatMessage, handle: string) =>
        mentionedUserId(message, handle, listed),
      forwardOf: (message: ChatMessage) => {
        const copy = message.forwarded_from;
        if (!copy) return null;
        return {
          hidden: hiddenForwardedText(copy, message, blockState, viewerId),
          author: resolveAuthorLabel(copy, nameFor, viewerId),
          channel: channelName(copy.channel_id),
        };
      },
    };
  }, [
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    imported,
    channels,
    blockState,
    viewerId,
  ]);
}

"use client";

import { useMemo } from "react";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import { useChatRowPeople } from "@repo/hooks/use-chat-row-people";
import type { RowKit } from "./row-kit";

/** Frapp's crest, on a post the system wrote (the chapter's own, #6133). */
export const SYSTEM_AVATAR_SRC = "/brand/system-avatar.png";
export const systemAvatar = () => SYSTEM_AVATAR_SRC;

/**
 * Who wrote each row of one conversation and what its people open, made
 * once by the conversation and handed to a thread beside it. The people
 * are the phone's too (`useChatRowPeople`). Web's own: a forwarded copy and a flag,
 * read against this conversation's block list.
 */
export function useRowPeople(input: {
  channelId: string;
  messages: readonly ChatMessage[];
  blockState: BlockState;
  viewerId: string | null;
}): Pick<
  RowKit,
  | "authorOf"
  | "nameOf"
  | "faceOf"
  | "mentionedIn"
  | "forwardOf"
  | "flagOf"
  | "flair"
> {
  const { channelId, messages, blockState, viewerId } = input;
  const people = useChatRowPeople({
    channelId,
    messages,
    viewerId,
    systemAvatar,
  });
  return useMemo(
    () => ({
      ...people,
      forwardOf: (message: ChatMessage) =>
        people.forwardOf(message, blockState),
      flagOf: (message: ChatMessage) => people.flagOf(message, blockState),
    }),
    [people, blockState],
  );
}

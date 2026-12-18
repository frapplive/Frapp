"use client";

import { useMemo } from "react";
import {
  useChannelMembers,
  useMemberDisplayNames,
  useMentionPickerSources,
} from "@repo/hooks";
import type { ComposerMentions } from "./mention-list";

/**
 * Who a conversation's `@` offers (#6450 step 3d): its readers and the roles
 * as it counts them (`useMentionPickerSources`, #6783, #6765), each person's
 * title from the channel's member list, and their face from the roster.
 * The names with a space in them come from the same hook.
 *
 * The reads are cached queries a thread's reply shares with its
 * conversation, so a reply asks for nothing more. A direct conversation,
 * whose header counts no readers, reads its member list here for the list,
 * as today's chat does: a group's `@` offers only its own people.
 */
export function useComposerMentions(channelId: string): ComposerMentions {
  const picker = useMentionPickerSources(channelId);
  const readers = useChannelMembers(channelId).data;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const titles = useMemo(
    () =>
      new Map(
        (readers ?? []).map((reader) => [reader.user_id, reader.title ?? null]),
      ),
    [readers],
  );
  return useMemo(
    () => ({
      members: picker.members ?? [],
      roles: picker.roles ?? [],
      spacedNames: picker.spacedNames,
      titleOf: (userId: string) => titles.get(userId) ?? null,
      avatarFor,
      avatarTintFor,
    }),
    [
      picker.members,
      picker.roles,
      picker.spacedNames,
      titles,
      avatarFor,
      avatarTintFor,
    ],
  );
}

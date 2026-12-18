import { useMemo } from "react";
import {
  useChannelMembers,
  useMemberDisplayNames,
  useMentionPickerSources,
} from "@repo/hooks";
import type { ComposerMentions } from "./use-mention-list";

/**
 * Who a conversation's `@` offers on the phone (#6996, step 4h), the same
 * reads as web's `useComposerMentions`: its readers and the roles as it
 * counts them (`useMentionPickerSources`), each person's title from the
 * channel's member list, and their face from the roster.
 * The names with a space in them come from the same hook.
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

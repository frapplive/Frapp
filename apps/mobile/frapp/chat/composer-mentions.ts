import { useMemo } from "react";
import {
  useChannelMembers,
  useChapterRoster,
  useMemberDisplayNames,
  useMentionPickerSources,
  useMentionRoles,
} from "@repo/hooks";
import { spacedMentionNames } from "@repo/validation";
import type { ComposerMentions } from "./use-mention-list";

/**
 * Who a conversation's `@` offers on the phone (#6996, step 4h), the same
 * reads as web's `useComposerMentions`: its readers and the roles as it
 * counts them (`useMentionPickerSources`), each person's title from the
 * channel's member list, and their face from the roster.
 *
 * The names with a space in them stay chapter-wide, since a message's text
 * is read chapter-wide: a pick inside "@Jane Doe" replaces all of it.
 */
export function useComposerMentions(channelId: string): ComposerMentions {
  const picker = useMentionPickerSources(channelId);
  const roster = useChapterRoster().data;
  const chapterRoles = useMentionRoles().data;
  const readers = useChannelMembers(channelId).data;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const spacedNames = useMemo(
    () =>
      spacedMentionNames(
        roster ?? [],
        (chapterRoles ?? []).map((role) => role.name),
      ),
    [roster, chapterRoles],
  );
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
      spacedNames,
      titleOf: (userId: string) => titles.get(userId) ?? null,
      avatarFor,
      avatarTintFor,
    }),
    [
      picker.members,
      picker.roles,
      spacedNames,
      titles,
      avatarFor,
      avatarTintFor,
    ],
  );
}

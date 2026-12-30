"use client";

import { useCallback } from "react";
import { isGroupConversation } from "@repo/validation";
import type { MemberAvatarTint } from "./member-avatar-color";
import { useMemberAvatarPaint } from "./member-avatar-paint";
import { otherMemberId } from "./hide-conversation";
import { isGroupRow, isOutsideRow } from "./shared-conversations";
import { useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/** A chapter as its letters are drawn on a face. */
type FaceChapter = {
  name: string;
  mark_text: string | null;
  color: string | null;
};

/** What a `Face` draws of someone, but for their name and its size. */
export type ConversationFace = {
  src: string | null;
  tint: MemberAvatarTint | null;
  /** Of someone at another chapter: whose letters their face wears. */
  chapter?: FaceChapter;
};

/** Someone at another chapter, from the finder, a card or a conversation. */
type Outside = {
  user_id: string | null;
  avatar_url: string | null;
  chapter: {
    name: string | null;
    mark_text: string | null;
    color: string | null;
  };
};

/**
 * The face of someone at another chapter. Only what came with them is drawn:
 * they can be on the roster here too, for another chapter than the one they
 * speak for.
 */
export function useOutsideFace(): (person: Outside) => ConversationFace {
  const paint = useMemberAvatarPaint();
  return useCallback(
    ({ user_id: userId, avatar_url: src, chapter }) => ({
      src,
      tint: userId ? paint(userId, null) : null,
      ...(chapter.name === null
        ? {}
        : { chapter: { ...chapter, name: chapter.name } }),
    }),
    [paint],
  );
}

/**
 * The other person's face in a conversation between two, wherever one is drawn:
 * Messages, its strip, a conversation's title, New message. `undefined` for a
 * group or a channel, which has no one face.
 */
export function useConversationFace(): (channel: {
  id: string;
  type: string;
  member_ids?: readonly string[] | null;
}) => ConversationFace | undefined {
  const viewerId = useViewerUserId();
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const outsideFace = useOutsideFace();
  return useCallback(
    (channel) => {
      if (isOutsideRow(channel)) {
        const { person, chapter } = channel;
        return outsideFace({ ...person, chapter });
      }
      const other =
        channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
      return other
        ? { src: avatarFor(other), tint: avatarTintFor(other) }
        : undefined;
    },
    [viewerId, avatarFor, avatarTintFor, outsideFace],
  );
}

/** One of a group's faces, and the name its letters are of. */
export type GroupFace = ConversationFace & { key: string; name: string | null };

/**
 * The first `count` faces of a group's others, for its header and Messages'
 * strip; none for any other conversation. The title beside them names people,
 * so nobody's wears their chapter's letters.
 */
export function useGroupFaces(): (
  channel: {
    id: string;
    type: string;
    member_ids?: readonly string[] | null;
  },
  count: number,
) => GroupFace[] {
  const viewerId = useViewerUserId();
  const { nameFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const paint = useMemberAvatarPaint();
  return useCallback(
    (channel, count) => {
      if (isGroupRow(channel)) {
        return channel.people.slice(0, count).map((person) => ({
          key: person.user_id,
          name: person.name,
          src: person.avatar_url,
          tint: paint(person.user_id, null),
        }));
      }
      if (!isGroupConversation(channel)) return [];
      return (channel.member_ids ?? [])
        .filter((id) => id !== viewerId)
        .slice(0, count)
        .map((id) => ({
          key: id,
          name: nameFor(id),
          src: avatarFor(id),
          tint: avatarTintFor(id),
        }));
    },
    [viewerId, nameFor, avatarFor, avatarTintFor, paint],
  );
}

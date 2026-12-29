import { useMemo } from "react";
import type { ChatMessage } from "@repo/chat-core/types";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import { chatRowPeople, mentionTargets } from "./chat-row-people";
import { useAuthorAvatars, useChannels } from "./use-chat";
import { useHanukkahCandles, useHolidayFlair } from "./use-chat-background";
import {
  asMentionCandidate,
  useConversationPeople,
} from "./conversation-people";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import { useMentionRoles } from "./use-roles";

/**
 * Who wrote each row of one conversation or thread and what its people open
 * (`chatRowPeople`, #7602), with the reads behind it: the roster, imported
 * authors' own pictures, the viewer's channels, and the Holiday season's
 * flair (#6919). Made once per list of rows, on web and the phone. Each app
 * adds what only it has: its crest (`systemAvatar`, which must be the same
 * function on every render) and where a profile opens.
 *
 * Between chapters each sender wears their chapter, and only the viewer's own
 * chapter's members have a profile to open: the server answers no one else's.
 */
export function useChatRowPeople<Src>(input: {
  channelId: string;
  /** The rows on screen, for their imported authors' pictures. */
  messages: readonly ChatMessage[];
  viewerId: string | null;
  systemAvatar: () => Src;
}) {
  const { channelId, messages, viewerId, systemAvatar } = input;
  const {
    nameFor,
    chatNameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    isPending: namesPending,
  } = useMemberDisplayNames();
  // Not until the chapter's names have loaded: a hat beside a name that is
  // about to change belongs to nobody (#6149).
  const flairOn = useHolidayFlair() && !namesPending;
  const candles = useHanukkahCandles();
  const imported = useAuthorAvatars(channelId, messages as ChatMessage[]).data;
  const channels = useChannels().data;
  const between = useConversationPeople();
  const roster = useChapterRoster().data;
  const members = useMemo(
    () => new Set(roster?.map((member) => member.user_id)),
    [roster],
  );
  return useMemo(() => {
    const { authorOf, ...people } = chatRowPeople({
      nameFor,
      // Chat names a member by their nickname when they have one (#8231).
      chatNameFor,
      avatarFor,
      avatarTintFor,
      roleColorFor,
      imported,
      channels,
      viewerId,
      systemAvatar,
      tagFor: between?.tagFor,
      opens: between ? (userId) => members.has(userId) : undefined,
    });
    return {
      ...people,
      authorOf: (message: ChatMessage) => ({
        ...authorOf(message),
        // A post the system wrote gets no flair.
        flair: message.sender_id !== SYSTEM_SENDER_ID,
      }),
      flair: { on: flairOn, candles },
    };
  }, [
    nameFor,
    chatNameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    flairOn,
    candles,
    imported,
    channels,
    viewerId,
    systemAvatar,
    between,
    members,
  ]);
}

/**
 * Who a conversation's `@` words could have addressed (`mentionTargets`),
 * for the provider around its rows. The roster is the read
 * `useMemberDisplayNames` already makes. Between chapters it is the people of
 * that conversation, and no role: a chapter's roles name nobody there.
 */
export function useMentionTargets() {
  const between = useConversationPeople();
  const members = useChapterRoster().data;
  const roles = useMentionRoles(null, { enabled: !between }).data;
  return useMemo(
    () =>
      between
        ? mentionTargets(between.people?.map(asMentionCandidate), [])
        : mentionTargets(members, roles),
    [between, members, roles],
  );
}

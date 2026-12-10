import { useMemo } from "react";
import { hiddenForwardedText, type BlockState } from "@repo/chat-core/blocks";
import {
  authorProfileUserId,
  mentionedUserId,
} from "@repo/chat-core/profile-targets";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useAuthorAvatars,
  useChannels,
  useChapterRoster,
  useHanukkahCandles,
  useHolidayFlair,
  useMemberDisplayNames,
  useMentionRoles,
} from "@repo/hooks";
import { isDirectChannel, SYSTEM_SENDER_ID } from "@repo/validation";
import { memberPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import type { RowKit } from "./message-row";
import { systemAvatar } from "./system-avatar";

/** A person as a `Face` draws them: their name, photo and initials' tint. */
export type PersonFace = Pick<
  ReturnType<RowKit["authorOf"]>,
  "name" | "src" | "tint"
>;

/**
 * Who wrote each row, made once per screen, for a channel and for a thread
 * pushed over it (#6979): the sender's name, face, initials' colour and
 * role mark, a person's name by id (a thread summary's faces) and their
 * face by id (who reacted, #6627), and the Holiday season's flair. One home, so a thread's rows name people as its
 * channel's do.
 *
 * And what today's chat draws that the first rows didn't (#7590): Frapp's
 * crest on its own posts and an imported author's own picture (#1231),
 * whose page a tap on the name, the face or an `@` chip opens (#3726), a
 * forwarded copy's author and channel (#4864), and a reply's quote.
 */
export function useRowPeople(input: {
  channelId: string;
  /** The rows on screen, for their imported authors' pictures. */
  messages: readonly ChatMessage[];
  viewerId: string | null;
}): Pick<
  RowKit,
  | "authorOf"
  | "nameOf"
  | "flair"
  | "openProfile"
  | "mentionedIn"
  | "forwardOf"
  | "quoteOf"
> & {
  faceOf: (userId: string) => PersonFace;
} {
  const { channelId, messages, viewerId } = input;
  const nav = useShellNav();
  const imported = useAuthorAvatars(channelId, messages as ChatMessage[]).data;
  const channels = useChannels().data;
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
  return useMemo(() => {
    const nameOf = (userId: string) =>
      resolveAuthorLabel({ sender_id: userId }, nameFor, null);
    const byId = new Map(messages.map((message) => [message.id, message]));
    const channelName = (id: string | null) => {
      if (!id || !Array.isArray(channels)) return null;
      const found = (
        channels as ReadonlyArray<{ id?: string; name?: string; type?: string }>
      ).find((row) => row.id === id);
      return found?.name && !isDirectChannel({ type: found.type ?? "" })
        ? found.name
        : null;
    };
    return {
      authorOf: (message: ChatMessage) => ({
        name: resolveAuthorLabel(message, nameFor, null),
        src:
          message.sender_id === SYSTEM_SENDER_ID
            ? systemAvatar()
            : resolveAuthorAvatar(message, avatarFor, imported),
        profileId: authorProfileUserId(message, nameFor),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
        roleColor: message.sender_id ? roleColorFor(message.sender_id) : null,
        // A post the system wrote gets none, as in today's chat.
        flair: message.sender_id !== SYSTEM_SENDER_ID,
      }),
      nameOf,
      faceOf: (userId: string) => ({
        name: nameOf(userId),
        src: avatarFor(userId),
        tint: avatarTintFor(userId),
      }),
      flair: { on: flairOn, candles },
      openProfile: (userId: string) => nav(memberPath(userId)),
      mentionedIn: (message: ChatMessage, handle: string) =>
        mentionedUserId(message, handle, nameFor),
      forwardOf: (message: ChatMessage, blockState: BlockState) => {
        const copy = message.forwarded_from;
        if (!copy) return null;
        return {
          hidden: hiddenForwardedText(copy, message, blockState, viewerId),
          author: resolveAuthorLabel(copy, nameFor, viewerId),
          channel: channelName(copy.channel_id),
        };
      },
      quoteOf: (message: ChatMessage) => {
        const original = message.reply_to_id
          ? byId.get(message.reply_to_id)
          : undefined;
        return original
          ? {
              name: resolveAuthorLabel(original, nameFor, null),
              text: replyPreviewText(original),
            }
          : null;
      },
    };
  }, [
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    flairOn,
    candles,
    nav,
    imported,
    channels,
    messages,
    viewerId,
  ]);
}

/**
 * A reaction chip's tap, as web's: it joins the reaction or takes the
 * member's back, and isn't counted toward their frequent emoji (only a pick
 * from the quick row or the picker is, `frapp-ui.md` § Emoji picker). The
 * writes are the screen's: the channel's, or the thread's, which name the
 * row's home.
 */
export function reactionToggle(
  viewerId: string | null,
  react: (messageId: string, emoji: string) => Promise<unknown>,
  unreact: (messageId: string, emoji: string) => Promise<unknown>,
): RowKit["toggleReaction"] {
  return (message, emoji) => {
    const reactors = message.reactions[reactionActionType(emoji)] ?? [];
    const mine = !!viewerId && reactors.includes(viewerId);
    void (mine ? unreact(message.id, emoji) : react(message.id, emoji));
  };
}

/**
 * Who a conversation's `@` words could have addressed, which a row's chips
 * are read against (`useMentionChips`): the chapter's names and its roles,
 * chapter-wide, since a message's names are resolved chapter-wide. The
 * roster is the read `useMemberDisplayNames` already makes.
 */
export function useMentionTargets() {
  const members = useChapterRoster().data;
  const roles = useMentionRoles().data;
  return useMemo(
    () => ({ members, roleNames: roles?.map((role) => role.name) }),
    [members, roles],
  );
}

"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { withForwardedMasked, type BlockState } from "@repo/chat-core/blocks";
import { canMuteSender, muteOfferedIn } from "@repo/chat-core/chat-mute";
import {
  canTimeOutSender,
  timeOutOfferedIn,
} from "@repo/chat-core/chat-timeout";
import {
  canFlagMessage,
  messageFlagOptions,
  messageFlagView,
  type MessageFlagView,
} from "@repo/chat-core/flags";
import {
  messageGifToFavorite,
  type MessageActions,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useGifAvailability,
  useGifFavorites,
  useToggleMessageGifFavorite,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { can, type ChatMessageFlag } from "@repo/validation";
import { toast } from "../ui/toast";
import type { MessageMenuInput } from "./message-menu";
import {
  BlockDialog,
  MuteDialog,
  TimeOutDialog,
  type BlockTarget,
  type ModerationTarget,
  type MuteTarget,
} from "./moderation-dialogs";

/** The rows `useMessageExtras` adds to a message's menu. */
export type MessageExtras = Pick<
  MessageMenuInput,
  "flag" | "canMention" | "gifFavorite" | "canTimeOut" | "canMute" | "blockName"
> & {
  on: Pick<
    MessageMenuInput["on"],
    | "flag"
    | "mention"
    | "toggleGifFavorite"
    | "removePreview"
    | "timeOut"
    | "mute"
    | "block"
  >;
};

/**
 * The rows today's chat has on a message that the new look's menu gained in
 * #7590, worked out once for a conversation and its thread: Flag (#3921),
 * Mention, the GIF star (#5772), Remove preview (#4806), and Time out
 * (#6006), Mute (#6334) and Block (#2687) on someone else's message. The
 * rules are chat-core's, the writes the hooks today's chat calls, and the
 * three moderation forms are `moderation-dialogs.tsx`, drawn by `node`.
 */
export function useMessageExtras(input: {
  channel: {
    id: string;
    name: string;
    type?: string | null;
    is_audit_log?: boolean | null;
  };
  viewerId: string | null;
  blockState: BlockState;
  permissions: readonly string[] | undefined;
  canManage: boolean;
  nameFor: (userId: string) => string | null;
  authorName: (message: ChatMessage) => string | null;
  /** `useChatChannel().flag`: a thread's reply writes to its thread's rows. */
  flag: (
    messageId: string,
    flag: ChatMessageFlag | null,
    threadRootId?: string | null,
  ) => Promise<unknown>;
  removePreview: (
    messageId: string,
    threadRootId?: string | null,
  ) => Promise<unknown>;
  /** Puts `@Name` in the draft; absent where there is no draft to add to. */
  mention?: (message: ChatMessage) => void;
}): {
  extrasFor: (message: ChatMessage, actions: MessageActions) => MessageExtras;
  flagOf: (message: ChatMessage) => MessageFlagView | null;
  node: ReactNode;
} {
  const {
    channel,
    viewerId,
    blockState,
    permissions,
    canManage,
    nameFor,
    authorName,
    flag,
    removePreview,
    mention,
  } = input;
  const isAuditLog = channel.is_audit_log === true;
  const timeOutHere = timeOutOfferedIn(
    can("members:timeout", permissions),
    channel,
  );
  const muteHere = muteOfferedIn(can("members:mute", permissions), channel);

  // The GIF star: read only where GIFs are set up, as today's row does.
  const gifs = useGifAvailability();
  const favorites = useGifFavorites(gifs.available);
  const toggleGif = useToggleMessageGifFavorite((error, { starred }) =>
    toast({
      line: `${starred ? "Couldn't add to favorites" : "Couldn't remove from favorites"}. ${error.message}`,
    }),
  ).mutate;
  const gifProvider = gifs.provider.toLowerCase();

  const [timingOut, setTimingOut] = useState<ModerationTarget | null>(null);
  const [muting, setMuting] = useState<MuteTarget | null>(null);
  const [blocking, setBlocking] = useState<BlockTarget | null>(null);

  const refused = useCallback(
    (error: unknown) => toast({ line: errorCopy(error) }),
    [],
  );

  const flagOf = useCallback(
    (message: ChatMessage) =>
      messageFlagView(message, viewerId, blockState, nameFor),
    [viewerId, blockState, nameFor],
  );

  const extrasFor = useCallback(
    (message: ChatMessage, actions: MessageActions): MessageExtras => {
      const own = !!viewerId && message.sender_id === viewerId;
      const senderId = message.sender_id;
      const name = authorName(message);
      const target = senderId
        ? { userId: senderId, name: name ?? "this member" }
        : null;
      const gif = gifs.available
        ? messageGifToFavorite(withForwardedMasked(message, blockState, viewerId))
        : null;
      const starrable = gif && gif.provider === gifProvider ? gif : null;
      const starred = starrable ? favorites.isStarred(starrable.id) : false;
      return {
        flag: canFlagMessage(message, viewerId, canManage, isAuditLog)
          ? {
              current: message.flag ?? null,
              options: messageFlagOptions(isAuditLog),
            }
          : undefined,
        canMention: !own && !!mention && !!senderId && actions.canReply,
        gifFavorite: starrable ? (starred ? "remove" : "add") : null,
        canTimeOut: canTimeOutSender(message, viewerId, timeOutHere),
        canMute: canMuteSender(message, viewerId, muteHere),
        blockName: name,
        on: {
          flag: (next) =>
            void flag(message.id, next, message.thread_root_id).catch(
              refused,
            ),
          mention: mention ? () => mention(message) : undefined,
          toggleGifFavorite: starrable
            ? () =>
                toggleGif({
                  messageId: message.id,
                  gif: starrable,
                  starred: !starred,
                })
            : undefined,
          removePreview: () =>
            void removePreview(message.id, message.thread_root_id).catch(
              refused,
            ),
          timeOut: target ? () => setTimingOut(target) : undefined,
          mute: target
            ? () =>
                setMuting({
                  ...target,
                  channel: { id: channel.id, name: channel.name },
                })
            : undefined,
          block: target
            ? () =>
                setBlocking({
                  ...target,
                  inDirectory: name !== null,
                })
            : undefined,
        },
      };
    },
    [
      viewerId,
      authorName,
      gifs.available,
      gifProvider,
      blockState,
      favorites,
      canManage,
      isAuditLog,
      mention,
      timeOutHere,
      muteHere,
      flag,
      refused,
      toggleGif,
      removePreview,
      channel.id,
      channel.name,
    ],
  );

  const node = useMemo(
    () => (
      <>
        <TimeOutDialog target={timingOut} onClose={() => setTimingOut(null)} />
        <MuteDialog target={muting} onClose={() => setMuting(null)} />
        <BlockDialog target={blocking} onClose={() => setBlocking(null)} />
      </>
    ),
    [timingOut, muting, blocking],
  );

  return { extrasFor, flagOf, node };
}

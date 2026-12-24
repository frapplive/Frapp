"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { BlockState } from "@repo/chat-core/blocks";
import { canMuteSender, muteOfferedIn } from "@repo/chat-core/chat-mute";
import {
  canTimeOutSender,
  timeOutOfferedIn,
} from "@repo/chat-core/chat-timeout";
import {
  canFlagMessage,
  messageFlagView,
  type MessageFlagView,
} from "@repo/chat-core/flags";
import type {
  MemberLookup,
  MessageActions,
} from "@repo/chat-core/message-actions";
import {
  canMentionSender,
  GIF_FAVORITE_FAILED,
  senderTarget,
  starrableGif,
} from "@repo/chat-core/message-extras";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  resolveAuthorName,
  useGifAvailability,
  useGifFavorites,
  useToggleMessageGifFavorite,
} from "@repo/hooks";
import type {
  BlockTarget,
  ModerationTarget,
  MuteTarget,
} from "@repo/hooks/moderation-forms";
import { can, type ChatMessageFlag } from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { errorToast } from "../ui/toast";
import type { MessageMenuInput } from "./message-menu";
import {
  BlockDialog,
  MuteDialog,
  TimeOutDialog,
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
 * #7590, for a conversation and its thread: Flag (#3921), Mention, the GIF
 * star (#5772), Remove preview (#4806), and Time out (#6006), Mute (#6334)
 * and Block (#2687) on someone else's message. The rules are chat-core's
 * (`@repo/chat-core/message-extras`, which the phone's sheet reads too), the
 * writes the hooks today's chat calls, and the three moderation forms are
 * `moderation-dialogs.tsx`, drawn by `node`.
 *
 * `chat.flag` and `chat.removePreview` toast a refusal themselves, so
 * nothing here toasts it again.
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
  /** Who the roster lists, for Block's question. */
  isMember: MemberLookup;
  /** A Block the API refused as "not a member": stop offering it for them. */
  onNotAMember: (userId: string) => void;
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
  mention?: (message: ChatMessage, name: string) => void;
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
    isMember,
    onNotAMember,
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
  const { available: gifsOn, provider: gifProvider } = useGifAvailability();
  const { isStarred } = useGifFavorites(gifsOn);
  const toggleGif = useToggleMessageGifFavorite((error, { starred }) =>
    errorToast({
      line: toastLine(
        starred ? GIF_FAVORITE_FAILED.add : GIF_FAVORITE_FAILED.remove,
        error.message,
      ),
      track: "message-extras: toast line",
    }),
  ).mutate;

  const [timingOut, setTimingOut] = useState<ModerationTarget | null>(null);
  const [muting, setMuting] = useState<MuteTarget | null>(null);
  const [blocking, setBlocking] = useState<BlockTarget | null>(null);

  const flagOf = useCallback(
    (message: ChatMessage) =>
      messageFlagView(message, viewerId, blockState, nameFor),
    [viewerId, blockState, nameFor],
  );

  const extrasFor = useCallback(
    (message: ChatMessage, actions: MessageActions): MessageExtras => {
      const name = resolveAuthorName(message, nameFor);
      const target = senderTarget(message, name, isMember);
      const gif = starrableGif(message, blockState, viewerId, {
        available: gifsOn,
        provider: gifProvider,
      });
      const starred = gif ? isStarred(gif.id) : false;
      const root = message.thread_root_id;
      return {
        flag: canFlagMessage(message, viewerId, canManage, isAuditLog)
          ? { current: message.flag ?? null, inAuditLog: isAuditLog }
          : undefined,
        canMention:
          !!mention &&
          canMentionSender(message, viewerId, name, actions.canReply),
        gifFavorite: gif ? (starred ? "remove" : "add") : null,
        canTimeOut: canTimeOutSender(message, viewerId, timeOutHere),
        canMute: canMuteSender(message, viewerId, muteHere),
        blockName: name,
        on: {
          flag: (next) =>
            void flag(message.id, next, root).catch(() => undefined),
          mention: mention && name ? () => mention(message, name) : undefined,
          toggleGifFavorite: gif
            ? () => toggleGif({ messageId: message.id, gif, starred: !starred })
            : undefined,
          removePreview: () =>
            void removePreview(message.id, root).catch(() => undefined),
          timeOut: target ? () => setTimingOut(target) : undefined,
          mute: target
            ? () =>
                setMuting({
                  ...target,
                  channel: { id: channel.id, name: channel.name },
                })
            : undefined,
          block: target ? () => setBlocking(target) : undefined,
        },
      };
    },
    [
      viewerId,
      nameFor,
      isMember,
      gifsOn,
      gifProvider,
      blockState,
      isStarred,
      canManage,
      isAuditLog,
      mention,
      timeOutHere,
      muteHere,
      flag,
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
        <BlockDialog
          target={blocking}
          onClose={() => setBlocking(null)}
          onNotAMember={onNotAMember}
        />
      </>
    ),
    [timingOut, muting, blocking, onNotAMember],
  );

  return { extrasFor, flagOf, node };
}

"use client";

import { useEffect, useMemo, useRef } from "react";
import { blockClearance } from "@repo/chat-core/blocks";
import { canChangeMessagePin } from "@repo/chat-core/message-actions";
import { cardLine, drawsNothing } from "@repo/chat-core/message-marks";
import { pinnedByName } from "@repo/chat-core/pins";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { formatDay, formatTimestampFull } from "@repo/formatting";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useBlockedUserIds,
  useChannels,
  useMemberDisplayNames,
  usePinnedMessages,
  useViewerUserId,
} from "@repo/hooks";
import { forwardedFacts } from "@repo/hooks/chat-row-facts";
import { useMentionChips } from "@repo/hooks/mention-chips";
import {
  MESSAGE_MENU_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Face } from "@repo/ui/web/face";
import { HoverWord } from "@repo/ui/web/hover-word";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { MessageWords } from "@repo/ui/web/message-words";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { ForwardedCard } from "./forwarded-card";
import { MessageGifImage } from "./gif-image";
import { MessageAttachments } from "./message-files";
import { MessageBody } from "./message-body";

/**
 * A channel's pinned messages (R15Messages): beside the conversation, each
 * pin as the whole message, newest pin first. Anyone who reads the channel
 * reads them; Unpin shows only to people who can pin.
 *
 * It lists every pin the channel has (`GET /v1/channels/{id}/pins`), not
 * only those in the part of the conversation already loaded, which is all
 * today's web list shows. A pin from a member the viewer blocked is left
 * out and counted, never drawn (`sender_blocked`, the timeline's rule).
 *
 * The line under a pin names who pinned it, "Pinned by Jordan · November
 * 22", as Slack and Discord name a pinner (#7220, `pinned_by` since #7193).
 * It reads "Pinned November 22" when no one can be named: a pin from before
 * the server kept the pinner, or a pinner the viewer blocked
 * (`pinnedByName`).
 */
export function PinnedPane({
  channelId,
  loadedPins,
  canManage,
  isAuditLog = false,
  onGo,
  onUnpin,
  onClose,
  back,
}: {
  channelId: string;
  /**
   * The pinned messages the open conversation holds, by id: when someone
   * pins or unpins while this is open, the list is read again.
   */
  loadedPins: string;
  /** `channels:manage`: the viewer may pin and unpin here. */
  canManage: boolean;
  /**
   * The chapter's audit log, where a pin may still be taken off though none
   * may be added (`canChangeMessagePin`, the message menu's rule, #7042).
   */
  isAuditLog?: boolean;
  onGo: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const pins = usePinnedMessages(channelId);
  const { refetch } = pins;

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void refetch();
  }, [loadedPins, refetch]);

  const { shown, hidden } = useMemo(() => {
    const rows = Array.isArray(pins.data)
      ? (pins.data as Parameters<typeof normalizeRow>[0][]).map(normalizeRow)
      : [];
    const live = rows.filter((message) => !message.is_deleted);
    return {
      shown: live.filter((message) => !message.sender_blocked),
      hidden: live.filter((message) => message.sender_blocked).length,
    };
  }, [pins.data]);

  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
  return (
    <Pane width={back ? "fill" : "side"} aria-label={SIDE_PANE_WORDS.pinned}>
      <PaneHeader
        compact
        title={SIDE_PANE_WORDS.pinned}
        // A count once there is something to count: "Pinned 4", never "Pinned 0".
        meta={shown.length > 0 ? String(shown.length) : undefined}
        back={back}
        onClose={back ? undefined : onClose}
      />
      {pins.isError && !pins.data ? (
        <div
          className={cn(
            "fr:flex fr:flex-1 fr:items-center fr:justify-center",
            edgeClass,
          )}
        >
          <ErrorCard
            title={SIDE_PANE_WORDS.pinnedFailed}
            error={pins.error}
            onRetry={() => void pins.refetch()}
          />
        </div>
      ) : !pins.data ? (
        <Skeleton
          label={SIDE_PANE_WORDS.pinnedLoading}
          className={cn("fr:flex-1 fr:pt-2", edgeClass)}
        >
          <SkeletonRow lead="person" width="long" />
          <SkeletonRow lead="person" />
        </Skeleton>
      ) : (
        <div
          data-scroll-gutter
          className={cn(
            "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4",
            edgeClass,
          )}
        >
          <div className="fr:flex fr:flex-col fr:gap-2.5">
            {shown.length === 0 && hidden === 0 ? (
              <EmptyPlace place="pinned" />
            ) : null}
            {shown.map((message) => (
              <PinnedMessage
                key={message.id}
                message={message}
                canUnpin={canChangeMessagePin(message, canManage, isAuditLog)}
                onGo={onGo}
                onUnpin={onUnpin}
              />
            ))}
            {hidden > 0 ? (
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {SIDE_PANE_WORDS.pinsHidden(hidden)}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </Pane>
  );
}

/** One pin: who wrote it and when, the whole message, and when it was pinned. */
function PinnedMessage({
  message,
  canUnpin,
  onGo,
  onUnpin,
}: {
  message: ChatMessage;
  canUnpin: boolean;
  onGo: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}) {
  const { nameFor, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const viewerId = useViewerUserId();
  const blockList = useBlockedUserIds();
  const chips = useMentionChips(message);
  const author = resolveAuthorLabel(message, nameFor, null);
  const pinner = pinnedByName(message, viewerId, blockList, nameFor);
  const sender = {
    name: author,
    src: resolveAuthorAvatar(message, avatarFor, undefined) ?? null,
    tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
  };
  const pinnedDay = formatDay(message.pinned_at);
  const asLine = cardLine(message);
  const forwarded = message.forwarded_from;
  const channels = useChannels().data;
  const facts = forwardedFacts(message, {
    nameFor,
    blockState: { ...blockList, cleared: blockClearance.snapshot(viewerId) },
    viewerId,
    channels,
  });
  // An officer's ⋯ holds Go to message and Unpin; a member who can't unpin
  // has one thing to do, so a press on the pin goes there, with an arrow
  // for it, not a menu of one (#7899; Paul, 12-14).
  const entries: MenuEntry[] = [
    {
      label: SIDE_PANE_WORDS.goToMessage,
      icon: "goTo",
      onSelect: () => onGo(message.id),
    },
    {
      label: MESSAGE_MENU_WORDS.unpin,
      icon: "unpin",
      onSelect: () => onUnpin(message.id),
    },
  ];
  return (
    <article
      onClick={
        canUnpin
          ? undefined
          : (event) => {
              // A link, a file or a chip inside it does its own thing.
              const target = event.target as HTMLElement;
              if (target.closest("a, button")) return;
              onGo(message.id);
            }
      }
      className={cn(
        "fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-3 fr:pt-2 fr:pb-3",
        canUnpin ? null : "fr:cursor-pointer fr:hover:bg-fill-hover",
      )}
    >
      <header className="fr:flex fr:items-center fr:gap-2">
        <Face
          name={sender.name}
          src={sender.src}
          tint={sender.tint}
          size="small"
        />
        <span className="fr:min-w-0 fr:truncate fr:text-label fr:font-semibold">
          <EmojiText text={author} />
        </span>
        <HoverWord
          word={formatTimestampFull(message.created_at) ?? undefined}
          verbatim
        >
          <time
            dateTime={message.created_at}
            className="fr:shrink-0 fr:text-small fr:text-text-muted"
          >
            {formatDay(message.created_at)}
          </time>
        </HoverWord>
        <span className="fr:flex-1" />
        {canUnpin ? (
          <MoreMenu
            size="small"
            label={moreLabel(SIDE_PANE_WORDS.pinOf(author))}
            entries={entries}
          />
        ) : (
          <IconButton
            symbol="goTo"
            size="small"
            label={SIDE_PANE_WORDS.goToPinOf(author)}
            word={SIDE_PANE_WORDS.goToPin}
            onClick={() => onGo(message.id)}
          />
        )}
      </header>
      <div className="fr:flex fr:flex-col fr:gap-1 fr:pt-1">
        {asLine === null && drawsNothing(message.content) ? null : (
          <MessageWords size="row" quiet={asLine !== null}>
            {asLine === null ? (
              <MessageBody content={message.content} chips={chips} />
            ) : (
              <EmojiText text={asLine} />
            )}
          </MessageWords>
        )}
        {forwarded && facts ? (
          <ForwardedCard
            forwarded={forwarded}
            facts={facts}
            gif={(gif) => <MessageGifImage gif={gif} />}
          />
        ) : null}
        {message.gif ? <MessageGifImage gif={message.gif} /> : null}
      </div>
      {message.attachment_count > 0 ? (
        <MessageAttachments
          message={message}
          confirmed
          sender={sender}
          onGoTo={() => onGo(message.id)}
        />
      ) : null}
      {pinnedDay ? (
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-1.5 fr:pt-2 fr:text-small fr:text-text-muted">
          <Symbol name="pin" size="small" />
          <EmojiText
            text={
              pinner
                ? SIDE_PANE_WORDS.pinnedByOn(pinner, pinnedDay)
                : SIDE_PANE_WORDS.pinnedOn(pinnedDay)
            }
          />
        </p>
      ) : null}
    </article>
  );
}

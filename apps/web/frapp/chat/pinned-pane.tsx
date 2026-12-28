"use client";

import { drawsNothing } from "@repo/chat-core/message-marks";
import { formatTimestampFull } from "@repo/formatting";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { type Pin, usePinnedList } from "@repo/hooks/use-pinned-list";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { ErrorCard } from "@repo/ui/web/error-card";
import { MessageWords } from "@repo/ui/web/message-words";
import { PinnedMessage } from "@repo/ui/web/pinned-message";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ForwardedCard } from "./forwarded-card";
import { MessageGifImage } from "./gif-image";
import { MessageAttachments } from "./message-files";
import { MessageBody } from "./message-body";
import { systemAvatar } from "./row-people";

/**
 * A channel's pinned messages (R15Messages): beside the conversation, each
 * pin as the whole message, newest pin first. Anyone who reads the channel
 * reads them; Unpin shows only to people who can pin.
 *
 * What it lists and how each pin is named are the phone's too
 * (`usePinnedList`).
 */
export function PinnedPane({
  channelId,
  canManage,
  isAuditLog = false,
  onGo,
  onUnpin,
  onClose,
  back,
}: {
  channelId: string;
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
  const {
    read,
    hidden,
    pins: shown,
  } = usePinnedList({ channelId, canManage, isAuditLog, systemAvatar });
  const { refetch } = read;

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
      {read.isError && !read.data ? (
        <div
          className={cn(
            "fr:flex fr:flex-1 fr:items-center fr:justify-center",
            edgeClass,
          )}
        >
          <ErrorCard
            title={SIDE_PANE_WORDS.pinnedFailed}
            error={read.error}
            onRetry={() => void refetch()}
          />
        </div>
      ) : !read.data ? (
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
            {shown.map((pin) => (
              <PinCard
                key={pin.message.id}
                pin={pin}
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

/** One pin, with what its message holds drawn as its row draws it. */
function PinCard({
  pin: { message, author, day, pinned, line, forwarded, canUnpin },
  onGo,
  onUnpin,
}: {
  pin: Pin<string>;
  onGo: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}) {
  const chips = useMentionChips(message);
  const sender = {
    name: author.name,
    src: author.src ?? null,
    tint: author.tint,
  };
  const go = () => onGo(message.id);
  return (
    <PinnedMessage
      author={sender}
      day={day}
      sentAt={message.created_at}
      sentOn={formatTimestampFull(message.created_at)}
      pinned={pinned}
      onGo={go}
      onUnpin={canUnpin ? () => onUnpin(message.id) : undefined}
    >
      {line !== null ? (
        <MessageWords size="row" quiet>
          <EmojiText text={line} />
        </MessageWords>
      ) : drawsNothing(message.content) ? null : (
        <MessageWords size="row">
          <MessageBody content={message.content} chips={chips} />
        </MessageWords>
      )}
      {message.forwarded_from && forwarded ? (
        <ForwardedCard
          forwarded={message.forwarded_from}
          facts={forwarded}
          gif={(gif) => <MessageGifImage gif={gif} />}
        />
      ) : null}
      {message.gif ? <MessageGifImage gif={message.gif} /> : null}
      {message.attachment_count > 0 ? (
        <MessageAttachments
          message={message}
          confirmed
          sender={sender}
          onGoTo={go}
        />
      ) : null}
    </PinnedMessage>
  );
}

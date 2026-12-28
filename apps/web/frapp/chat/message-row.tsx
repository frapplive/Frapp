"use client";

import { memo, useCallback, useState, type SyntheticEvent } from "react";
import { viewerImages, type ViewerImage } from "@repo/chat-core/attachments";
import { readSystemAuditPayload } from "@repo/chat-core/cards";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import { mentionsViewer } from "@repo/chat-core/mentions-viewer";
import {
  canOpenMessageActions,
  isOwnMessage,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import { useMessageAttachments } from "@repo/hooks";
import { useLocalDay } from "@repo/hooks/use-now";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { ContextMenu } from "@repo/ui/web/menu";
import { mayShowAgendaOffer } from "./agenda-offer";
import type { AlbumOfferKit } from "./album-offer";
import { fileAt } from "./photo-viewer";
import { BubbleRow, chipsRideBubble } from "./row-bubbles";
import type { RowKit } from "./row-kit";
import {
  LEAD_GAP_CLASS,
  leadOf,
  ROW_CLASS,
  ROW_INSET_CLASS,
  RUN_NEXT_CLASS,
  RUN_START_CLASS,
} from "./row-lead";
import { LineRow } from "./row-lines";
import { AuditRow, TombstoneRow } from "./row-quiet";
import { hasReactions } from "./row-reactions";
import { RowToolbar } from "./row-toolbar";
import { UnderWords } from "./row-under";
import { useRowParts } from "./use-row-parts";

/**
 * One message in a conversation (R6Chat, R6Menu, R15Messages): the sender's
 * face and name where a run of their messages starts, the words (or an
 * event, poll or task's card, R6Cards), the files, the reactions and the
 * reply count, and on hover a short toolbar whose
 * "..." opens the same menu a right click does.
 *
 * It draws in the member's density (the rules in `@repo/chat-core/density` and
 * `grouping`), as the phone's row does
 * (`apps/mobile/frapp/chat/message-row.tsx`):
 *
 * - **Cozy**: the face, then the name and time where a run starts, then
 *   the words.
 * - **Compact**: the time in a gutter, and the name leading the words.
 * - **Bubbles**: others' messages on the left in a raised bubble with its
 *   edge, the viewer's on the right in the chapter's colour. A run stacks
 *   with its corners tucked on the speaker's side, the name and time once
 *   above it, the face once beside its last bubble. A card, files, a GIF and
 *   a forwarded copy draw bare on the speaker's side, never in a bubble.
 */

export type { RowKit } from "./row-kit";

/**
 * A row that pings the viewer (R6Chat): the chapter's colour, and a bar. The
 * bar takes 2 of the row's inset, so nothing in the row moves and a Bubbles
 * stack stays in line, as the phone's overlay bar does.
 */
const MENTION_ROW_CLASS =
  "fr:border-l-2 fr:border-accent-primary fr:bg-accent-subtle-bg fr:pl-2";
const PLAIN_ROW_CLASS = "fr:hover:bg-fill-hover";
const HELD_ROW_CLASS = "fr:bg-fill-hover";
/** The row a jump landed on, for a moment: a link, a pin, a search hit. */
const LIT_ROW_CLASS = "fr:bg-fill-active";

export const MessageRow = memo(function MessageRow({
  message,
  startsRun,
  endsRun = true,
  tombstone,
  stale,
  lit = false,
  receipt,
  albumOffer,
  agendaPending = false,
  hints = false,
  kit,
}: {
  message: ChatMessage;
  /** The first of a run of one sender's messages: face and name. */
  startsRun: boolean;
  /**
   * The last of its run (`decorateThread`'s `endsRun`): Bubbles draws the
   * face beside it and rounds its bubble's bottom corner. A lone row is both.
   */
  endsRun?: boolean;
  /** A message from a member the viewer blocked: one quiet line. */
  tombstone: boolean;
  /** Blocked when it was read, and since unblocked. */
  stale?: boolean;
  /** A jump just landed here: lit for a moment, so the eye finds it. */
  lit?: boolean;
  /** Row-level read receipt, when supplied by the timeline. */
  receipt?: ConversationReadStatus | null;
  /** Row-level album offer, when supplied by the timeline. */
  albumOffer?: AlbumOfferKit | null;
  /** Whether an agenda-add mutation is in flight for this row. */
  agendaPending?: boolean;
  /**
   * Draws the hint Frapp found in the viewer's own message (#6299, #7870):
   * the channel's timeline does, a thread's replies don't, as today.
   */
  hints?: boolean;
  kit: RowKit;
}) {
  if (tombstone) return <TombstoneRow stale={stale} kit={kit} />;
  const audit = readSystemAuditPayload(message);
  if (audit) return <AuditRow message={message} audit={audit} kit={kit} />;
  return (
    <SentMessage
      message={message}
      startsRun={startsRun}
      endsRun={endsRun}
      lit={lit}
      receipt={receipt}
      albumOffer={albumOffer}
      agendaPending={agendaPending}
      hints={hints}
      kit={kit}
    />
  );
});

type SentMessageProps = {
  message: ChatMessage;
  startsRun: boolean;
  endsRun: boolean;
  lit: boolean;
  receipt?: ConversationReadStatus | null;
  albumOffer?: AlbumOfferKit | null;
  agendaPending: boolean;
  hints: boolean;
  kit: RowKit;
};

/**
 * A sent message. One with files reads them here too, for its menu's
 * Download (#7567): the read its photos already hold (`MessageFiles`),
 * joined, never fetched twice. One without reads nothing.
 */
function SentMessage(props: SentMessageProps) {
  return props.message.attachment_count > 0 ? (
    <SentMessageWithFiles {...props} />
  ) : (
    <SentMessageBody {...props} photos={undefined} />
  );
}

function SentMessageWithFiles(props: SentMessageProps) {
  const { message } = props;
  const files = useMessageAttachments(
    message.channel_id,
    message.id,
    message._status === "confirmed",
    { refetchOnMount: false },
  );
  return (
    <SentMessageBody
      {...props}
      photos={files.data ? viewerImages(files.data) : undefined}
    />
  );
}

function SentMessageBody({
  message,
  startsRun,
  endsRun,
  lit,
  receipt = null,
  albumOffer = null,
  agendaPending,
  hints,
  kit,
  photos,
}: SentMessageProps & {
  /** The message's photos, once its files are read (#7567). */
  photos: readonly ViewerImage[] | undefined;
}) {
  const parts = useRowParts(message, kit);
  const [menuOpen, setMenuOpen] = useState(false);
  // The toolbar's picker and the one after the reactions each open alone.
  const [picking, setPicking] = useState(false);
  const [pickingMore, setPickingMore] = useState(false);
  // The toolbar's buttons are drawn once the row is first pointed at or
  // focused: no one sees them before that, and drawn on every row they were
  // the largest part of opening a conversation (#7607).
  const [reached, setReached] = useState(false);
  const reach = useCallback(() => setReached(true), []);
  const confirmed = message._status === "confirmed";
  const canOpenMenu = canOpenMessageActions(message, kit.viewerId);
  const menuEntries = useCallback(
    () => kit.menuOf(message, photos),
    [kit, message, photos],
  );
  // The file a right click (or a finger's press and hold) landed on: a photo
  // is the one the row's own menu copies (#8634). Its "..." is about the whole message.
  const [pressedFileId, setPressedFileId] = useState<string | null>(null);
  const pressedEntries = useCallback(
    () => kit.menuOf(message, photos, pressedFileId),
    [kit, message, photos, pressedFileId],
  );
  const notePressed = photos
    ? (event: SyntheticEvent) => setPressedFileId(fileAt(event.target))
    : undefined;
  const inFlight = !confirmed && message._status !== "failed";
  const showToolbar = confirmed && !message.is_deleted;
  const held = menuOpen || picking || pickingMore;
  // The author line's time, with its day before today (Paul, 2026-12-21);
  // Compact's gutter keeps the clock, the day line above naming the day.
  // Read again when the day turns.
  useLocalDay();
  const time = formatMessageTime(message.created_at);
  // The member's density here (`useChatDensity`): Compact leads with the
  // time and puts the name before the words, Bubbles sides the words in a
  // bubble.
  const lead = leadOf(kit);
  // Only Bubbles sides a message: the viewer's own sits right, on the accent.
  const own = lead === "bubbles" && isOwnMessage(message, kit.viewerId);
  const agendaOffer =
    kit.agenda != null &&
    mayShowAgendaOffer(message, kit.agenda.meeting, kit.viewerId);
  const chipsOnBubble =
    lead === "bubbles" &&
    hasReactions(message, kit) &&
    chipsRideBubble(parts, { albumOffer: !!albumOffer, agendaOffer });
  const under = (
    <UnderWords
      message={message}
      kit={kit}
      author={parts.author}
      lead={lead}
      own={own}
      albumOffer={albumOffer}
      agendaOffer={agendaOffer}
      agendaPending={agendaPending}
      chipsOnBubble={chipsOnBubble}
      picking={pickingMore}
      onPickingChange={setPickingMore}
      hints={hints}
      receipt={receipt}
    />
  );
  const row = (
    <div
      role="listitem"
      data-message-id={message.id}
      onPointerOver={reach}
      onFocusCapture={reach}
      onPointerDownCapture={notePressed}
      onContextMenuCapture={notePressed}
      className={cn(
        ROW_CLASS,
        LEAD_GAP_CLASS[lead],
        startsRun ? RUN_START_CLASS[lead] : RUN_NEXT_CLASS[lead],
        mentionsViewer(message, kit.viewerId)
          ? MENTION_ROW_CLASS
          : cn(
              ROW_INSET_CLASS,
              lit ? LIT_ROW_CLASS : held ? HELD_ROW_CLASS : PLAIN_ROW_CLASS,
            ),
      )}
    >
      {lead === "bubbles" ? (
        <BubbleRow
          parts={parts}
          startsRun={startsRun}
          endsRun={endsRun}
          own={own}
          time={time}
          inFlight={inFlight}
          chipsOnBubble={chipsOnBubble}
        >
          {under}
        </BubbleRow>
      ) : (
        <LineRow
          parts={parts}
          lead={lead}
          startsRun={startsRun}
          time={time}
          inFlight={inFlight}
        >
          {under}
        </LineRow>
      )}
      {showToolbar && reached ? (
        <RowToolbar
          message={message}
          kit={kit}
          own={own}
          held={held}
          picking={picking}
          onPickingChange={setPicking}
          menuEntries={canOpenMenu ? menuEntries : null}
          onMenuOpenChange={setMenuOpen}
        />
      ) : null}
    </div>
  );
  return showToolbar && canOpenMenu ? (
    <ContextMenu entries={pressedEntries} label={MESSAGE_MENU_WORDS.menuLabel}>
      {row}
    </ContextMenu>
  ) : (
    row
  );
}

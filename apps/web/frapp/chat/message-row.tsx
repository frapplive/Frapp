"use client";

import {
  memo,
  useCallback,
  useContext,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { viewerImages, type ViewerImage } from "@repo/chat-core/attachments";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import { mentionsViewer } from "@repo/chat-core/mentions-viewer";
import { readSystemAuditPayload, auditLineText } from "@repo/chat-core/cards";
import {
  cardNote,
  minutesCardNote,
  readDrawnCard,
} from "@repo/chat-core/card-lines";
import {
  messageFlagCaption,
  type MessageFlagView,
} from "@repo/chat-core/flags";
import {
  canOpenMessageActions,
  isDrawnCard,
  isOwnMessage,
  opensThread,
  showsEditedMarker,
} from "@repo/chat-core/message-actions";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import {
  TOMBSTONE_STALE_TEXT,
  TOMBSTONE_TEXT,
} from "@repo/chat-core/block-copy";
import { FORWARDED_LABEL } from "@repo/chat-core/forwarded";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import { reactedByLabel } from "@repo/chat-core/reactors";
import { emojiFromActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  formatLastReplyWhen,
  formatMessageTime,
  formatTimeOfDay,
  formatTimestampFull,
} from "@repo/formatting";
import { useLocalDay } from "@repo/hooks/use-now";
import { useMessageAttachments } from "@repo/hooks";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { useReplyQuote } from "@repo/hooks/reply-quotes";
import { size, space, replyAnatomy } from "@repo/theme/tokens";
import {
  CHAT_PICKER_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Emoji, EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { IconButton } from "../ui/icon-button";
import { ContextMenu, MoreMenu } from "../ui/menu";
import { SkeletonControl } from "../ui/states";
import {
  importedReactionGlyph,
  selectImportedReactions,
} from "@repo/chat-core/imported-reactions";
import { ChatHintLine } from "./chat-hint-line";
import { mayShowAgendaOffer, MessageAgendaOffer } from "./agenda-offer";
import { AlbumOfferLine, type AlbumOfferKit } from "./album-offer";
import { recordEmojiUse, useQuickReactions } from "./emoji-choices";
import { EmojiPicker } from "./emoji-picker";
import { ForwardedCard, type ForwardedFacts } from "./forwarded-card";
import { MessageGifImage } from "./gif-image";
import { LinkPreviewCard } from "./link-preview";
import { FaceHat, NameFlair } from "./flair";
import { MessageBody } from "./message-body";
import { readBidAcceptedPayload } from "@repo/chat-core/bid-accepted";
import { S } from "../ui/symbol";
import { BidAcceptedCard } from "./bid-accepted-card";
import { MessageCard } from "./message-card";
import { MessageFiles } from "./message-files";
import { OnAccentContext } from "./on-accent";
import { fileAt } from "./photo-viewer";
import { ReadLine } from "./read-check";
import { ReplyBubble, ReplyLine } from "./reply-quote";
import type { RowKit } from "./row-kit";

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

const ROW_CLASS =
  "fr:group fr:relative fr:-mx-2.5 fr:flex fr:rounded-control fr:pr-2.5";
/** A row's left inset; a mention row's bar takes 2 of it (`MENTION_ROW_CLASS`). */
const ROW_INSET_CLASS = "fr:pl-2.5";
/**
 * The space between the lead (a face, or Compact's time) and the words:
 * 14 in Cozy, 8 in Compact's.
 */
const LEAD_GAP_CLASS = {
  cozy: "fr:gap-3.5",
  compact: "fr:gap-2",
  bubbles: "fr:gap-2.5",
} as const;
/**
 * Where a reply's line drops from and its quote starts, from the row's
 * content (`ReplyLine`): in Cozy from the face's centre to the words' edge
 * (the face, then `gap-3.5`); in Compact from the words' edge (the 56 gutter,
 * then `gap-2`) to a run past it, as Compact has no face to draw from.
 */
const REPLY_ANCHOR = {
  cozy: { from: size.faceLarge / 2, to: size.faceLarge + space[3.5] },
  compact: {
    from: space[14] + space[2],
    to: space[14] + space[2] + replyAnatomy.run,
  },
} as const;
/** Compact's lead: the time, in a 56 gutter, set to the words' edge. */
const COMPACT_GUTTER_CLASS =
  "fr:flex fr:w-14 fr:shrink-0 fr:justify-end fr:whitespace-nowrap fr:text-caption fr:text-text-faint";
/** A Compact run starts closer to the row above than a Cozy one. */
const COMPACT_RUN_START_ROW_CLASS = "fr:mt-1 fr:py-0.5";
/** Compact's name: one step above the words, at 700 (#6642). */
const COMPACT_NAME_CLASS = "fr:text-title fr:font-bold";
/**
 * The first row of a run: its space above and its padding, and its face's
 * drop. The conversation's loading skeleton draws its shapes with them, so
 * the rows land where the shapes were (`conversation-skeleton.tsx`).
 */
export const RUN_START_ROW_CLASS = "fr:mt-2 fr:gap-3.5 fr:py-1.5";
export const RUN_START_FACE_CLASS = "fr:mt-0.5";
/**
 * Bubbles' spacing: a run starts 16 below the row above, a stacked bubble 2,
 * and the bubble is its own padding.
 */
const BUBBLES_RUN_START_ROW_CLASS = "fr:mt-4 fr:py-0";
const BUBBLES_STACKED_ROW_CLASS = "fr:mt-0.5 fr:py-0";
/**
 * The most of the row a bubble takes: 85%, 75% from 640 wide, and never
 * past 36rem. The stack measures itself (`fr:@container`).
 */
const BUBBLE_MEASURE_CLASS =
  "fr:flex fr:min-w-0 fr:max-w-17/20 fr:@bubble-wide:max-w-3/4";
const BUBBLE_CLASS =
  "fr:min-w-0 fr:max-w-bubble fr:rounded-bubble fr:px-3 fr:py-1.5 fr:text-body fr:break-words fr:whitespace-pre-wrap";
/**
 * Theirs: raised, with its edge, which is load-bearing: raised on the pane is
 * about 1.1:1, too faint to be an edge alone.
 */
const BUBBLE_THEIRS_CLASS =
  "fr:border fr:border-line fr:bg-raised fr:text-text";
/** Yours: the chapter's colour under its own text (`OnAccentContext`). */
const BUBBLE_OWN_CLASS = "fr:bg-accent-primary fr:text-accent-on-primary";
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
/**
 * The hover toolbar sits over the row's top corner on the open side: the
 * right, or the left over the viewer's own bubbles, which take the right in
 * Bubbles (Messenger and WhatsApp's web apps put a bubble's actions on its
 * open side too).
 */
const TOOLBAR_CLASS =
  "fr:absolute fr:-top-4 fr:z-sticky fr:flex fr:items-center fr:gap-0.5 fr:rounded-button fr:border fr:border-line fr:bg-float fr:p-0.5 fr:shadow-bar";
/** A message still sending is grey until the server has it. */
const WORDS_STATE_CLASSES = {
  settled: "fr:text-text",
  sending: "fr:text-text-faint",
} as const;
const TOOLBAR_SHOWN_CLASS = "fr:flex";
const TOOLBAR_HIDDEN_CLASS =
  "fr:hidden fr:group-hover:flex fr:group-focus-within:flex";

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
  if (tombstone) {
    const lead = leadOf(kit);
    return (
      <div
        role="listitem"
        className={cn(
          ROW_CLASS,
          ROW_INSET_CLASS,
          LEAD_GAP_CLASS[lead],
          "fr:py-1",
        )}
      >
        <LeadSpace lead={lead} />
        <p className="fr:m-0 fr:text-meta fr:text-text-faint fr:italic">
          {stale ? TOMBSTONE_STALE_TEXT : TOMBSTONE_TEXT}
        </p>
      </div>
    );
  }
  const audit = readSystemAuditPayload(message);
  if (audit) return <AuditLine message={message} kit={kit} />;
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
  const [menuOpen, setMenuOpen] = useState(false);
  // The toolbar's picker and the one after the reactions each open alone.
  const [picking, setPicking] = useState(false);
  const [pickingMore, setPickingMore] = useState(false);
  // The toolbar's buttons are drawn once the row is first pointed at or
  // focused: no one sees them before that, and drawn on every row they were
  // the largest part of opening a conversation (#7607).
  const [reached, setReached] = useState(false);
  const reach = useCallback(() => setReached(true), []);
  const chips = useMentionChips(message);
  // Held still across renders (and across reaction toggles on this row), so
  // the words' memo holds and a row isn't parsed again unless its mentions or
  // roster change.
  const { openProfile, mentionedIn } = kit;
  const mentionsKey = (message.mentions ?? []).join(",");
  const onChip = useMemo(() => {
    if (!openProfile) return undefined;
    const mentionTarget = {
      mentions: mentionsKey ? mentionsKey.split(",") : [],
    } as ChatMessage;
    return (handle: string) => {
      const id = mentionedIn(mentionTarget, handle);
      return id
        ? (event: MouseEvent<HTMLButtonElement>) =>
            openProfile(id, event.currentTarget)
        : null;
    };
  }, [openProfile, mentionedIn, mentionsKey]);
  const author = kit.authorOf(message);
  // The Holiday season's flair (#6919): on a member's post, never the
  // system's, once the season is on and the chapter's names have loaded.
  const flair = !!kit.flair?.on && !!author.flair;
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
  // The quote of what it answers (#8205): not over a deleted reply, which
  // no longer says anything to answer with.
  const replyToId = message.is_deleted ? null : message.reply_to_id;
  const quote = useReplyQuote(kit.quotes, replyToId);
  const openQuote = replyToId ? () => kit.jumpTo(replyToId) : undefined;
  const failed = message._status === "failed";
  const flag = kit.flagOf?.(message) ?? null;
  const showAgendaOffer =
    kit.agenda != null &&
    mayShowAgendaOffer(message, kit.agenda.meeting, kit.viewerId);
  const pinged = mentionsViewer(message, kit.viewerId);
  const held = menuOpen || picking || pickingMore;
  // The author line's time, with its day before today (Paul, 2026-12-21);
  // Compact's gutter keeps the clock, the day line above naming the day.
  // Read again when the day turns.
  useLocalDay();
  const time = formatMessageTime(message.created_at);
  const clock = formatTimeOfDay(message.created_at);
  const fullTime = formatTimestampFull(message.created_at) ?? undefined;
  const showToolbar = confirmed && !message.is_deleted;
  const wordsState: keyof typeof WORDS_STATE_CLASSES =
    confirmed || failed ? "settled" : "sending";
  const card = readDrawnCard(message);
  // A yes to a bid (#6561): a card `readDrawnCard` doesn't know yet.
  const bidCard = card ? null : readBidAcceptedPayload(message);
  const note =
    card?.kind === "minutes"
      ? minutesCardNote(message, card.payload)
      : card?.kind === "document" || card?.kind === "shared_event"
        ? card.payload.note
        : // A poll, task or event sent with words over it (#8187).
          card
          ? cardNote(message)
          : null;
  // The member's density here (`useChatDensity`): Compact leads with the
  // time and puts the name before the words, Bubbles sides the words in a
  // bubble.
  const lead = leadOf(kit);
  const compact = lead === "compact";
  const bubbles = lead === "bubbles";
  // Only Bubbles sides a message: the viewer's own sits right, on the accent.
  const own = bubbles && isOwnMessage(message, kit.viewerId);
  // Words to lead: not a card, and not a message of only files or a GIF.
  const nameLeadsWords =
    compact && startsRun && !card && hasLeadableWords(message);
  const compactName = compact ? (
    <>
      <ProfileOpener
        userId={author.profileId ?? null}
        kit={kit}
        label={author.name}
        className={cn("fr:min-w-0 fr:text-text", COMPACT_NAME_CLASS)}
      >
        <span
          data-slot="author-name"
          className="fr:truncate"
          style={author.roleColor ? { color: author.roleColor } : undefined}
        >
          <EmojiText text={author.name} />
        </span>
      </ProfileOpener>
      {flair ? <NameFlair candles={kit.flair?.candles ?? null} /> : null}
    </>
  ) : null;

  const face = (
    <ProfileOpener
      userId={author.profileId ?? null}
      kit={kit}
      label={author.name}
      // Cozy's face tops its run; Bubbles' sits at the foot of its gutter,
      // as the phone's does.
      className={cn(
        !bubbles && "fr:self-start",
        !bubbles && RUN_START_FACE_CLASS,
      )}
      spoken={false}
    >
      {/* The face clips its picture, so the season's hat sits on a
          box around it (#6919). */}
      <span className="fr:relative fr:inline-grid" data-slot="row-face">
        <Face
          name={author.name}
          src={author.src}
          tint={author.tint}
          size="large"
        />
        {flair ? <FaceHat /> : null}
      </span>
    </ProfileOpener>
  );
  const timeNode = (
    <HoverWord word={fullTime} verbatim>
      <time
        dateTime={message.created_at}
        className="fr:shrink-0 fr:text-small fr:text-text-faint"
      >
        {time}
      </time>
    </HoverWord>
  );
  // Cozy's name line, and Bubbles' over a run's first bubble: the name, then
  // the time. The viewer's own bubble is told by its side, so it shows the
  // time alone; a screen reader still hears whose it is, as the phone's row
  // says. In Bubbles a flag rides this line, never the bubble's fill, where red
  // words on the chapter's colour can't be read (a flagged row always starts a
  // run).
  const byline = (
    <div
      data-slot="byline"
      // A long name and a day's time (#8536) wrap the time under the name
      // rather than cut the name short.
      className={cn(
        "fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-2",
        own && "fr:self-end",
      )}
    >
      {own ? (
        <span className="fr:sr-only" data-slot="author-name">
          {author.name}
        </span>
      ) : (
        <>
          <ProfileOpener
            userId={author.profileId ?? null}
            kit={kit}
            label={author.name}
            className="fr:min-w-0 fr:text-body fr:font-semibold fr:text-text"
          >
            {/* A role colour `roleColorOrNull` passed, contrast-checked
                against the conversation's surfaces (#7189). */}
            <span
              data-slot="author-name"
              className="fr:truncate"
              style={author.roleColor ? { color: author.roleColor } : undefined}
            >
              <EmojiText text={author.name} />
            </span>
          </ProfileOpener>
          {flair ? <NameFlair candles={kit.flair?.candles ?? null} /> : null}
        </>
      )}
      {timeNode}
      {bubbles && flag ? <FlagCaption flag={flag} under /> : null}
    </div>
  );
  const edited = showsEditedMarker(message) ? (
    <span
      className={cn(
        "fr:ml-1.5 fr:text-small",
        own ? "fr:text-accent-on-primary" : "fr:text-text-faint",
      )}
    >
      {MESSAGE_WORDS.edited}
    </span>
  ) : null;
  // Bubbles: Pinned trails the bubble's words, as Edited does (§ Trailing
  // markers), and takes the line under a card or files only when there is
  // no bubble; the flag is on the byline.
  const pinnedHere = message.is_pinned && !message.is_deleted;
  const pinnedInBubble = pinnedHere ? (
    <span
      className={cn(
        "fr:ml-1.5 fr:text-small",
        own ? "fr:text-accent-on-primary" : "fr:text-text-faint",
      )}
    >
      {MESSAGE_WORDS.pinned}
    </span>
  ) : null;
  const marksUnder = hasRowMarks(message, flag) ? (
    <div
      data-slot="card-marks"
      className="fr:mt-1 fr:flex fr:flex-wrap fr:gap-x-1.5"
    >
      <RowMarks message={message} flag={flag} under />
    </div>
  ) : null;
  const sendingSpoken =
    message._status === "pending" ? (
      <span className="fr:sr-only">{MESSAGE_WORDS.sending}</span>
    ) : null;
  // Bubbles' chips ride the bubble's lower corner, overlapping it by 8
  // (#8029), when they come straight under its words; under a card, files or a
  // line they sit below, as in Cozy.
  const drawn = drawnReactions(message, kit);
  const chipsOnBubble =
    bubbles &&
    drawn.entries.length + drawn.imported.length + drawn.coming > 0 &&
    hasBubbleWords(message) &&
    !card &&
    !bidCard &&
    !message.forwarded_from &&
    message.attachment_count === 0 &&
    !(message.link_preview && !message.is_deleted) &&
    !albumOffer &&
    !(showAgendaOffer && kit.agenda) &&
    !message.gif;
  // Under the words, in every density: on the speaker's side in Bubbles.
  const tail = (
    <>
      {message.attachment_count > 0 ? (
        <MessageFiles
          message={message}
          confirmed={confirmed}
          sender={author}
          onReply={kit.canReply ? () => kit.startReply(message) : undefined}
          onGoTo={() => kit.jumpTo(message.id)}
        />
      ) : null}
      {/* The link's card (#4806): the server clears it on a deleted or
          masked row; the deleted check covers a cached row it hasn't
          reached yet. */}
      {message.link_preview && !message.is_deleted ? (
        // In a Bubbles stack the card would shrink to its words; this holds
        // it at the column's width (to its own cap), as in Cozy, so its
        // picture's held shape doesn't jump when it loads.
        <div
          data-slot="link-preview-width"
          className={bubbles ? "fr:w-full fr:max-w-side-pane" : undefined}
        >
          <LinkPreviewCard
            preview={message.link_preview}
            channelId={message.channel_id}
            messageId={message.id}
          />
        </div>
      ) : null}
      {albumOffer ? <AlbumOfferLine offer={albumOffer} /> : null}
      {showAgendaOffer && kit.agenda ? (
        <MessageAgendaOffer
          message={message}
          viewerId={kit.viewerId}
          meeting={kit.agenda.meeting}
          pending={agendaPending}
          onAdd={kit.agenda.onAdd}
          onOpen={kit.agenda.onOpen}
        />
      ) : null}
      {message.gif ? <MessageGifImage gif={message.gif} /> : null}
      <Reactions
        message={message}
        kit={kit}
        own={own}
        overlap={chipsOnBubble}
        picking={pickingMore}
        onPickingChange={setPickingMore}
      />
      {kit.openThread && message.thread && message.thread.reply_count > 0 ? (
        <ThreadSummary
          message={message}
          kit={kit}
          onOpen={() => kit.openThread?.(message)}
        />
      ) : null}
      {failed ? (
        <div className="fr:mt-1 fr:flex fr:items-center fr:gap-2">
          <span className="fr:text-meta fr:text-bad">
            {message._final && message._error
              ? message._error
              : MESSAGE_WORDS.notSent}
          </span>
          {/* Refused because its module is off: only Discard (#5448). */}
          {message._final ? null : (
            <Button
              size="small"
              variant="quiet"
              onClick={() => kit.retry(message)}
            >
              {MESSAGE_WORDS.retry}
            </Button>
          )}
          <Button
            size="small"
            variant="quietDanger"
            onClick={() => kit.discard(message)}
          >
            {MESSAGE_WORDS.discard}
          </Button>
        </div>
      ) : null}
      {hints && !!kit.viewerId && message.sender_id === kit.viewerId ? (
        <ChatHintLine
          messageId={message.id}
          stale={message.is_deleted || !!message.edited_at}
        />
      ) : null}
      {receipt ? <ReadLine status={receipt} /> : null}
    </>
  );
  const rowFillClass = pinged
    ? MENTION_ROW_CLASS
    : cn(
        ROW_INSET_CLASS,
        lit ? LIT_ROW_CLASS : held ? HELD_ROW_CLASS : PLAIN_ROW_CLASS,
      );

  let content: ReactNode;
  if (bubbles) {
    // A bubble holds words: a card, files, a GIF and a forwarded copy draw
    // bare beside it. Minutes' note is words.
    const bubbleWords = card || bidCard ? note : hasBubbleWords(message);
    const bubble = bubbleWords ? (
      <div className={BUBBLE_MEASURE_CLASS}>
        <div
          data-slot={own ? "bubble-own" : "bubble-theirs"}
          className={cn(
            BUBBLE_CLASS,
            own ? BUBBLE_OWN_CLASS : BUBBLE_THEIRS_CLASS,
            tuckedClass(own, startsRun, endsRun),
            // A send in flight dims the bubble, not its words' colour.
            !confirmed && !failed && "fr:opacity-in-flight",
            // Room under the words for the chips riding its corner.
            chipsOnBubble && "fr:pb-3.5",
          )}
        >
          <OnAccentContext.Provider value={own}>
            {note ? (
              <MessageBody content={note} chips={chips} />
            ) : (
              <Words
                message={message}
                chips={chips}
                onChip={onChip}
                copy={false}
              />
            )}
          </OnAccentContext.Provider>
          {edited}
          {pinnedInBubble}
        </div>
      </div>
    ) : null;
    const drawnCard = bidCard ? (
      <BidAcceptedCard payload={bidCard} />
    ) : card ? (
      <MessageCard message={message} card={card} kit={kit} />
    ) : null;
    content = (
      <>
        {own ? null : (
          // The face's gutter is held on every row of theirs, so a stack's
          // bubbles line up; the face itself sits beside the last.
          <span
            data-slot="bubble-gutter"
            className="fr:flex fr:w-face-large fr:shrink-0 fr:items-end"
          >
            {endsRun ? face : null}
          </span>
        )}
        <div
          data-slot="bubble-stack"
          className={cn(
            "fr:@container fr:flex fr:min-w-0 fr:flex-1 fr:flex-col",
            own ? "fr:items-end" : "fr:items-start",
          )}
        >
          {startsRun ? byline : null}
          {quote ? <ReplyBubble quote={quote} onOpen={openQuote} /> : null}
          {bubble}
          {drawnCard ? (
            // A card frames itself, on the speaker's side; one still
            // sending is dimmed in the bubble's place.
            <div
              className={cn(
                "fr:flex fr:w-full fr:flex-col",
                own ? "fr:items-end" : "fr:items-start",
                !confirmed && !failed && "fr:opacity-in-flight",
              )}
            >
              {drawnCard}
            </div>
          ) : (
            <ForwardedCopy
              message={message}
              chips={chips}
              forward={kit.forwardOf(message)}
            />
          )}
          {pinnedHere && !bubble ? (
            <div
              data-slot="card-marks"
              className="fr:mt-1 fr:text-small fr:text-text-faint"
            >
              {MESSAGE_WORDS.pinned}
            </div>
          ) : null}
          {sendingSpoken}
          {tail}
        </div>
      </>
    );
  } else {
    content = (
      <>
        {compact ? (
          // Compact's lead is the time: the run's first row always shows it,
          // a follow-on reveals its own with the row (opacity, so a screen
          // reader still hears when each was sent).
          <HoverWord word={fullTime} verbatim>
            <time
              dateTime={message.created_at}
              data-slot={startsRun ? "compact-time" : "gutter-time"}
              className={cn(
                COMPACT_GUTTER_CLASS,
                "fr:h-6 fr:items-center",
                !startsRun &&
                  "fr:opacity-hidden fr:group-hover:opacity-shown fr:group-focus-within:opacity-shown fr:pointer-coarse:opacity-shown",
              )}
            >
              {clock}
            </time>
          </HoverWord>
        ) : startsRun ? (
          face
        ) : (
          <span className="fr:w-face-large fr:shrink-0" />
        )}
        <div className="fr:min-w-0 fr:flex-1">
          {startsRun && compact && !nameLeadsWords ? (
            // A card, or a message of only files or a GIF: the name takes a
            // line of its own above it.
            <div
              data-slot="author-line"
              className="fr:flex fr:items-baseline fr:gap-2"
            >
              {compactName}
            </div>
          ) : null}
          {startsRun && !compact ? byline : null}
          {bidCard ? (
            <>
              <BidAcceptedCard payload={bidCard} />
              {marksUnder}
            </>
          ) : card ? (
            <>
              {/* Minutes sent to the channel carry the sender's note above
                  the card, never the fallback line the card already says. */}
              {note ? (
                <div
                  className={cn(
                    "fr:text-body fr:break-words fr:whitespace-pre-wrap",
                    WORDS_STATE_CLASSES[wordsState],
                  )}
                >
                  <MessageBody content={note} chips={chips} />
                  {edited}
                </div>
              ) : null}
              <MessageCard message={message} card={card} kit={kit} />
              {/* A card has no last line of words to ride, so its marks take
                  a line of their own under it, as the phone's wordless row
                  does. */}
              {marksUnder}
            </>
          ) : (
            <div
              className={cn(
                "fr:text-body fr:break-words fr:whitespace-pre-wrap",
                nameLeadsWords && "fr:flow-root",
                WORDS_STATE_CLASSES[wordsState],
              )}
            >
              {nameLeadsWords ? (
                // Compact's name leads the words' first line, floated so the
                // text flows beside it and wraps back under it.
                <span
                  data-slot="author-line"
                  className="fr:float-left fr:mr-2 fr:flex fr:items-baseline fr:gap-1.5"
                >
                  {compactName}
                </span>
              ) : null}
              <Words
                message={message}
                chips={chips}
                onChip={onChip}
                forward={kit.forwardOf(message)}
              />
              {edited}
              {/* After the last line of every row, as today's (#2872). */}
              <RowMarks message={message} flag={flag} />
              {sendingSpoken}
            </div>
          )}
          {card ? sendingSpoken : null}
          {tail}
        </div>
      </>
    );
    if (quote) {
      // The quote takes a line over the whole row, so its line can rise
      // from the face (Compact: the words' edge) into it (`ReplyLine`).
      const anchor = REPLY_ANCHOR[compact ? "compact" : "cozy"];
      content = (
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
          <ReplyLine
            quote={quote}
            from={anchor.from}
            to={anchor.to}
            onOpen={openQuote}
          />
          <div className={cn("fr:flex", LEAD_GAP_CLASS[lead])}>{content}</div>
        </div>
      );
    }
  }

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
        bubbles
          ? startsRun
            ? BUBBLES_RUN_START_ROW_CLASS
            : BUBBLES_STACKED_ROW_CLASS
          : startsRun
            ? compact
              ? COMPACT_RUN_START_ROW_CLASS
              : RUN_START_ROW_CLASS
            : "fr:py-0.5",
        rowFillClass,
      )}
    >
      {content}
      {showToolbar && reached ? (
        <div
          className={cn(
            TOOLBAR_CLASS,
            own ? "fr:left-2" : "fr:right-2",
            held ? TOOLBAR_SHOWN_CLASS : TOOLBAR_HIDDEN_CLASS,
          )}
        >
          {kit.canReact ? <QuickReactions message={message} kit={kit} /> : null}
          {kit.canReact ? (
            <EmojiPicker
              open={picking}
              onOpenChange={setPicking}
              side="bottom"
              countsPick={false}
              onPick={(emoji) => reactWith(kit, message, emoji)}
              trigger={
                <IconButton label={MESSAGE_MENU_WORDS.react} size="small">
                  <S.react aria-hidden="true" />
                </IconButton>
              }
            />
          ) : null}
          {kit.canReply ? (
            <IconButton
              label={MESSAGE_MENU_WORDS.reply}
              size="small"
              onClick={() => kit.startReply(message)}
            >
              <S.reply aria-hidden="true" />
            </IconButton>
          ) : null}
          {kit.openThread && opensThread(message) ? (
            <IconButton
              label={MESSAGE_MENU_WORDS.replyInThread}
              size="small"
              onClick={() => kit.openThread?.(message)}
            >
              <S.thread aria-hidden="true" />
            </IconButton>
          ) : null}
          {canOpenMenu ? (
            <MoreMenu
              label={MESSAGE_MENU_WORDS.menuLabel}
              entries={menuEntries}
              size="small"
              onOpenChange={setMenuOpen}
            />
          ) : null}
        </div>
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

/**
 * The words of a message: its text, a card's one line, or "Deleted". A
 * pinned message is drawn whole with these too (R15Messages), where an
 * event, poll or task keeps its one line: the pinned list is a list of
 * raised rows, and a card inside one wouldn't stand apart from it. Open it
 * from there to see the card in the conversation.
 */
export function Words({
  message,
  chips,
  onChip,
  forward,
  copy = true,
}: {
  message: ChatMessage;
  chips: (token: string) => boolean;
  /** A press on an `@` chip (`MessageBody`). */
  onChip?: (
    handle: string,
  ) => ((event: MouseEvent<HTMLButtonElement>) => void) | null;
  /**
   * A forwarded copy's facts, which draw its whole card (#4864); without
   * them a copy is drawn as its words under "Forwarded" (the pinned list).
   */
  forward?: ForwardedFacts | null;
  /**
   * Draws a forwarded copy after the words. Bubbles draws it bare beside the
   * bubble instead (`ForwardedCopy`), so it passes `false`.
   */
  copy?: boolean;
}) {
  // On the viewer's own bubble the quiet lines keep the bubble's own text,
  // since a faint grey on the accent isn't a pair (`OnAccentContext`).
  const onAccent = useContext(OnAccentContext);
  if (message.is_deleted) {
    return (
      <span className={onAccent ? "fr:italic" : "fr:text-text-faint"}>
        {MESSAGE_WORDS.deleted}
      </span>
    );
  }
  if (isDrawnCard(message)) {
    return (
      <span className={onAccent ? undefined : "fr:text-text-muted"}>
        <EmojiText text={replyPreviewText(message)} />
      </span>
    );
  }
  return (
    <>
      {message.content.trim() ? (
        <MessageBody content={message.content} chips={chips} onChip={onChip} />
      ) : null}
      {copy ? (
        <ForwardedCopy message={message} chips={chips} forward={forward} />
      ) : null}
    </>
  );
}

/**
 * A forwarded copy (#4864): its whole card from its facts, or without them
 * its words under "Forwarded" (the pinned list). Nothing for a copy whose
 * original was deleted or whose sender the viewer blocked.
 */
function ForwardedCopy({
  message,
  chips,
  forward,
}: {
  message: ChatMessage;
  chips: (token: string) => boolean;
  forward?: ForwardedFacts | null;
}) {
  const copy = message.forwarded_from;
  if (!copy || message.is_deleted || isDrawnCard(message)) return null;
  if (forward) {
    return (
      <ForwardedCard
        forwarded={copy}
        facts={forward}
        gif={(gif) => <MessageGifImage gif={gif} />}
      />
    );
  }
  if (copy.deleted || copy.sender_blocked) return null;
  return (
    <span className="fr:mt-1 fr:block fr:border-l-2 fr:border-line-strong fr:pl-3">
      <span className="fr:block fr:text-small fr:text-text-faint">
        {FORWARDED_LABEL}
      </span>
      <MessageBody content={copy.content} chips={chips} />
    </span>
  );
}

/**
 * A sender's face or name, which opens their profile card floating beside
 * it (#3726; Paul, 2026-12-17), as Discord and X open a member's card from
 * either. Plain where no one is behind it (`authorProfileUserId`).
 */
function ProfileOpener({
  userId,
  kit,
  label,
  className,
  spoken = true,
  children,
}: {
  userId: string | null;
  kit: RowKit;
  label: string;
  className?: string;
  /** The name is read with the row; the face beside it isn't read twice. */
  spoken?: boolean;
  children: ReactNode;
}) {
  const { openProfile } = kit;
  if (!userId || !openProfile) {
    return <span className={cn("fr:flex", className)}>{children}</span>;
  }
  return (
    <button
      type="button"
      onClick={(event) => openProfile(userId, event.currentTarget)}
      aria-label={spoken ? undefined : MESSAGE_WORDS.openProfile(label)}
      tabIndex={spoken ? undefined : -1}
      className={cn(
        "fr:flex fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:hover:underline",
        FOCUS_CLASS,
        className,
      )}
    >
      {children}
    </button>
  );
}

type Lead = "cozy" | "compact" | "bubbles";

/**
 * How a row leads: Cozy's face, Compact's time in its gutter, or Bubbles' face
 * beside a stack's last bubble. A row with no density set draws Cozy.
 */
function leadOf(kit: RowKit): Lead {
  return kit.density ?? "cozy";
}

/**
 * Whether a message has words for a bubble: its own text, a card's one line,
 * or the "Deleted" line. One of only files, a GIF or a forwarded copy draws
 * them bare, with no empty bubble above.
 */
function hasBubbleWords(message: ChatMessage): boolean {
  return hasLeadableWords(message) || isDrawnCard(message);
}

/**
 * A bubble's corners: round, except on the speaker's side toward a bubble
 * of the same stack, which tucks (top on a follow-on, bottom on all but the
 * last), as the phone's `tucked` does.
 */
const tuckedClass = (own: boolean, startsRun: boolean, endsRun: boolean) =>
  cn(
    !startsRun &&
      (own ? "fr:rounded-tr-bubble-tucked" : "fr:rounded-tl-bubble-tucked"),
    !endsRun &&
      (own ? "fr:rounded-br-bubble-tucked" : "fr:rounded-bl-bubble-tucked"),
  );

/**
 * Whether a message has words for Compact's name to lead: its own text, or
 * the "Deleted" line. A message of only files, a GIF or a forwarded copy
 * puts the name on a line of its own above them.
 */
function hasLeadableWords(message: ChatMessage): boolean {
  return message.is_deleted || message.content.trim().length > 0;
}

/** The lead's room on a row that draws none: a tombstone, an audit line. */
function LeadSpace({ lead }: { lead: Lead }) {
  return (
    <span
      className={
        lead === "compact"
          ? "fr:w-14 fr:shrink-0"
          : "fr:w-face-large fr:shrink-0"
      }
    />
  );
}

/** Chapter changes in the audit log: one quiet line, as today's chat has. */
function AuditLine({ message, kit }: { message: ChatMessage; kit: RowKit }) {
  // Read so the day words move when the day turns (#8536).
  useLocalDay();
  const payload = readSystemAuditPayload(message);
  if (!payload) return null;
  const { phrase, detail } = auditLineText(payload);
  const actor = payload.actor_user_id
    ? kit.nameOf(payload.actor_user_id)
    : null;
  const lead = leadOf(kit);
  return (
    <div
      role="listitem"
      className={cn(
        ROW_CLASS,
        ROW_INSET_CLASS,
        LEAD_GAP_CLASS[lead],
        "fr:py-1",
      )}
    >
      <LeadSpace lead={lead} />
      <p className="fr:m-0 fr:min-w-0 fr:text-meta fr:text-text-muted">
        <EmojiText text={actor ? `${actor} ${phrase}` : phrase} />
        {detail ? `: ${detail}` : null}
        <span className="fr:ml-2 fr:text-small fr:text-text-faint">
          {formatMessageTime(message.created_at)}
        </span>
      </p>
    </div>
  );
}

const CHIP_CLASS =
  "fr:inline-flex fr:h-chip fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:px-2 fr:text-small fr:font-semibold fr:tabular-nums";
const CHIP_ON_CLASS =
  "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text";
const CHIP_OFF_CLASS =
  "fr:border-line fr:bg-fill-hover fr:text-text fr:hover:bg-fill-active";

/**
 * Reacts with `emoji`, or takes the member's own back (`reactionPick`). Only
 * an add counts toward the member's frequent emoji.
 */
function reactWith(kit: RowKit, message: ChatMessage, emoji: string) {
  const pick = reactionPick(message, emoji, kit.viewerId);
  if (pick.adds) recordEmojiUse(pick.emoji);
  kit.toggleReaction(message, pick.emoji);
}

/**
 * The toolbar's quick reactions (#6735, direction A): the member's four most
 * used emoji, or the four defaults until they have their own, one press
 * each, as Slack's hover bar offers. Named by the emoji
 * itself, which a screen reader reads by its name: the catalogue of names
 * stays in the picker's chunk.
 */
function QuickReactions({
  message,
  kit,
}: {
  message: ChatMessage;
  kit: RowKit;
}) {
  const ranked = useQuickReactions();
  // A press re-ranks the row; the buttons hold still until the pointer or
  // the focus leaves them, so a quick second click lands where the first
  // did rather than on the emoji that slid under it.
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const quick = held ?? ranked;
  return (
    <span
      // Under a finger each 32 button reaches 44 (`REACH_CLASS`): the gaps
      // open so no reach covers the emoji beside it (#6940).
      className="fr:flex fr:items-center fr:gap-0.5 fr:pointer-coarse:gap-3"
      onPointerLeave={() => setHeld(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(null);
      }}
    >
      {quick.map((emoji) => (
        <IconButton
          track="message-row: react with"
          key={emoji}
          size="small"
          label={CHAT_PICKER_WORDS.reactWith(emoji)}
          onClick={() => {
            setHeld(quick);
            reactWith(kit, message, emoji);
          }}
          className="fr:text-body"
        >
          <Emoji emoji={emoji} />
        </IconButton>
      ))}
    </span>
  );
}

/**
 * The reaction chips a row draws. Keyed by the stored action (`reaction:` and
 * the emoji), as today's chips read them, after the viewer's block list: a
 * blocked member's reaction is neither counted nor named (#2632). An imported
 * message's reactions (Discord, #7870) are totals only, as today's chat draws
 * them, since who reacted came over as a count.
 */
function drawnReactions(message: ChatMessage, kit: RowKit) {
  const entries = Object.entries(kit.reactionsOf(message)).flatMap(
    ([action, users]) => {
      const emoji = emojiFromActionType(action);
      return emoji && users.length > 0 ? [[emoji, users] as const] : [];
    },
  );
  const imported = selectImportedReactions(message.kind, message.payload);
  return { entries, imported, coming: kit.reactionsComing?.(message) ?? 0 };
}

/** The reactions under a message (R6Chat): tap one to add yours or take it back. */
function Reactions({
  message,
  kit,
  own,
  picking,
  onPickingChange,
  overlap = false,
}: {
  message: ChatMessage;
  kit: RowKit;
  /** Under the viewer's own bubble: a wrapped line of chips sits right too. */
  own: boolean;
  picking: boolean;
  onPickingChange: (open: boolean) => void;
  /**
   * Bubbles, straight under the bubble: on its lower corner, the speaker's
   * side, overlapping it by 8, each chip on an opaque base so the bubble
   * doesn't show through its tint.
   */
  overlap?: boolean;
}) {
  const { entries, imported, coming } = drawnReactions(message, kit);
  if (entries.length + imported.length + coming === 0) return null;
  const onBase = (key: string, chip: ReactNode) =>
    overlap ? (
      <span
        key={key}
        data-slot="chip-base"
        className="fr:inline-flex fr:rounded-full fr:bg-raised"
      >
        {chip}
      </span>
    ) : (
      chip
    );
  return (
    <div
      data-slot="reactions"
      data-overlap={overlap || undefined}
      className={cn(
        "fr:flex fr:flex-wrap fr:items-center fr:gap-1.5",
        overlap ? "fr:relative fr:-mt-2 fr:max-w-bubble fr:px-2" : "fr:mt-1.5",
        own && "fr:justify-end",
      )}
    >
      {imported.map((reaction) => {
        const glyph = importedReactionGlyph(reaction);
        const key = `imported:${reaction.emoji}:${reaction.name ?? ""}`;
        return onBase(
          key,
          <span
            key={key}
            role="img"
            aria-label={MESSAGE_WORDS.importedReaction(reaction.count, glyph)}
            data-slot="imported-reaction"
            className={cn(CHIP_CLASS, CHIP_OFF_CLASS, "fr:pointer-events-none")}
          >
            <span aria-hidden="true">
              {glyph === reaction.emoji ? <Emoji emoji={glyph} /> : glyph}
            </span>
            <span aria-hidden="true">{reaction.count}</span>
          </span>,
        );
      })}
      {entries.map(([emoji, users]) => {
        const mine = !!kit.viewerId && users.includes(kit.viewerId);
        return onBase(
          emoji,
          <HoverWord
            key={emoji}
            // "Reacted with 👍 by You, Alex Brandt and 3 others" (#6627).
            word={reactedByLabel(emoji, users, kit.viewerId, kit.nameOf)}
            verbatim
          >
            <button
              type="button"
              aria-pressed={mine}
              aria-label={MESSAGE_WORDS.reactedWith(users.length, emoji)}
              disabled={!kit.canReact}
              onClick={() => kit.toggleReaction(message, emoji)}
              className={cn(
                CHIP_CLASS,
                mine ? CHIP_ON_CLASS : CHIP_OFF_CLASS,
                FOCUS_CLASS,
              )}
            >
              <span aria-hidden="true">
                <Emoji emoji={emoji} />
              </span>
              {users.length}
            </button>
          </HoverWord>,
        );
      })}
      {Array.from({ length: coming }, (_, chip) =>
        onBase(
          `coming:${chip}`,
          <SkeletonControl
            key={`coming:${chip}`}
            size="chip"
            className="fr:w-control fr:rounded-full"
          />,
        ),
      )}
      {kit.canReact
        ? onBase(
            "react",
            <EmojiPicker
              open={picking}
              onOpenChange={onPickingChange}
              side="bottom"
              align="start"
              countsPick={false}
              onPick={(emoji) => reactWith(kit, message, emoji)}
              trigger={
                <IconButton label={MESSAGE_MENU_WORDS.react} size="small">
                  <S.react aria-hidden="true" />
                </IconButton>
              }
            />,
          )
        : null}
    </div>
  );
}

/**
 * The replies a message started (R6Chat): who answered, how many, and when
 * last. Pressing it opens the thread beside the conversation (R6Thread).
 */
function ThreadSummary({
  message,
  kit,
  onOpen,
}: {
  message: ChatMessage;
  kit: RowKit;
  onOpen: () => void;
}) {
  useLocalDay();
  const thread = message.thread;
  if (!thread) return null;
  const last = thread.last_reply_at
    ? formatLastReplyWhen(thread.last_reply_at)
    : "";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "fr:mt-1.5 fr:inline-flex fr:h-control-small fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-button fr:border fr:border-line fr:bg-fill-hover fr:pr-3 fr:pl-1 fr:text-meta fr:text-text-muted fr:hover:border-line-strong fr:hover:text-text",
        FOCUS_CLASS,
      )}
    >
      {/* Who answered is shown, not read: the count names the button. */}
      <span className="fr:flex" aria-hidden="true">
        {thread.recent_sender_ids.slice(0, 3).map((id) => (
          // Their photo, as their own rows wear it (#7602).
          <Face
            key={id}
            {...(kit.faceOf?.(id) ?? { name: kit.nameOf(id) })}
            size="small"
            className="fr:-ml-1 fr:first:ml-0"
          />
        ))}
      </span>
      <span className="fr:font-semibold fr:text-accent-text">
        {MESSAGE_WORDS.replies(thread.reply_count)}
      </span>
      {last ? <span>{MESSAGE_WORDS.lastReplyAt(last)}</span> : null}
    </button>
  );
}

/** Whether a row carries the pinned mark or a flag caption. */
function hasRowMarks(
  message: ChatMessage,
  flag: MessageFlagView | null,
): boolean {
  return (message.is_pinned && !message.is_deleted) || flag !== null;
}

/**
 * The marks after a row's last line: Pinned, and the flag's caption
 * ("Important · flagged by Sam"). On words they ride the last line; under a
 * card they take a line of their own.
 */
function RowMarks({
  message,
  flag,
  under = false,
}: {
  message: ChatMessage;
  flag: MessageFlagView | null;
  /** On a line of its own under a card, where its box spaces the marks. */
  under?: boolean;
}) {
  return (
    <>
      {message.is_pinned && !message.is_deleted ? (
        <span
          className={cn(
            "fr:text-small fr:text-text-faint",
            !under && "fr:ml-1.5",
          )}
        >
          {MESSAGE_WORDS.pinned}
        </span>
      ) : null}
      {flag ? <FlagCaption flag={flag} under={under} /> : null}
    </>
  );
}

/** A flag's caption: "Important · flagged by Sam". */
function FlagCaption({
  flag,
  under = false,
}: {
  flag: MessageFlagView;
  under?: boolean;
}) {
  return (
    <span
      data-slot="message-flag"
      className={cn(
        "fr:text-small",
        !under && "fr:ml-1.5",
        // Important reads in red, as today's row does; a lighter flag is
        // only a caption.
        flag.important ? "fr:font-semibold fr:text-bad" : "fr:text-text-faint",
      )}
    >
      {messageFlagCaption(flag)}
    </span>
  );
}

import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
} from "react-native";
import { isViewableImage } from "@repo/chat-core/attachments";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
} from "@repo/chat-core/forwarded";
import {
  cardNote,
  minutesCardNote,
  readDrawnCard,
} from "@repo/chat-core/card-lines";
import {
  auditLineText,
  readSystemAuditPayload,
  type SystemAuditPayload,
} from "@repo/chat-core/cards";
import { reactionChipsComing, visibleReactions } from "@repo/chat-core/blocks";
import type { ChatDensity } from "@repo/chat-core/density";
import {
  canOpenMessageActions,
  isOwnMessage,
  showsEditedMarker,
} from "@repo/chat-core/message-actions";
import { mentionsViewer } from "@repo/chat-core/mentions-viewer";
import { emojiFromActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  formatLastReplyWhen,
  formatMessageTime,
  formatTimeOfDay,
} from "@repo/formatting";
import { useLocalDay } from "@repo/hooks/use-now";
import type { MessageAttachment } from "@repo/hooks";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { useReplyQuote } from "@repo/hooks/reply-quotes";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { pressHaptic } from "@/lib/haptics";
import { usePickReaction, type PickReaction } from "@/lib/chat/pick-reaction";
import {
  SEE_WHO_REACTED_A11Y_LABEL,
  useSeeReactions,
  type SeeReactions,
} from "@/lib/chat/see-reactions";
import {
  color,
  opacity,
  radius,
  replyAnatomy,
  size,
  space,
  text,
} from "../theme";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";
import { Emoji, emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { Symbol } from "../ui/symbol";
import { useAccent } from "../ui/provider";
import { touchReach } from "../ui/touch";
import { readBidAcceptedPayload } from "@repo/chat-core/bid-accepted";
import { ChatHintLine } from "./chat-hint-line";
import { BidAcceptedCard } from "./bid-accepted-card";
import { FaceHat, NameFlair } from "./flair";
import { ForwardedCard, type ForwardedFacts } from "./forwarded-card";
import { LinkPreviewCard } from "./link-preview";
import { MessageCard } from "./message-card";
import {
  MessageFiles,
  MessageGifTile,
  openChatFile,
  spokenFiles,
  type GifControl,
} from "./message-files";
import { PhotoViewer } from "./photo-viewer";
import { ReplyBubble, ReplyLine } from "./reply-quote";
import type { RowKit } from "./row-kit";
import {
  AlbumOfferLine,
  albumOfferActions,
  runAlbumOfferAction,
  type AlbumOfferKit,
} from "./album-offer";
import {
  MessageBody,
  linkActions,
  type ChipPress,
  parseMessageBody,
  runLinkAction,
} from "./message-body";

export type { RowKit } from "./row-kit";

/**
 * One message in a conversation on the phone (#6851, the phone's half of
 * R6Chat), in the member's density (the rules in `@repo/chat-core/density` and
 * `grouping`):
 *
 * - **Cozy**: the sender's face, then their name, role mark and time on one
 *   line where a run of their messages starts, then the words. As tight as
 *   today's phone chat (Paul, 2026-12-03): no space the boards' bigger type
 *   would add.
 * - **Compact**: no face and no name line. The time and name lead the
 *   words' first line, and runs sit closer.
 * - **Bubbles**: others' messages on the left in a raised bubble with its
 *   edge, the viewer's on the right in the chapter's colour. A run stacks
 *   with its corners tucked on the speaker's side, the name and time once
 *   above it, the face once beside its last bubble.
 *
 * The role mark is today's: the name takes the colour of the sender's
 * highest-ranked coloured role. During the Holiday season a hat sits on the
 * face and a mark follows the name (`./flair`). A message the outbox
 * couldn't send stays, with Retry and Delete (realtime-resilience rule 6);
 * one still on its way is dimmed until the server has it. The words are
 * drawn by `MessageBody`, and each link in them is also an action on the
 * row, which is one element to a screen reader.
 *
 * Its reactions sit under the words (Bubbles: under the bubble, on the
 * speaker's side) as chips, each emoji drawn in Noto with its count; a tap
 * adds the member's or takes it back (#6735, step e1). The row is one
 * element to a screen reader, so the reactions are read in its label and
 * each chip is also an action on it.
 *
 * Press and hold opens the message's sheet (#6978): a tap you can feel, and
 * the row stays lit while its sheet is up. A screen reader finds the same
 * sheet as the row's "Message actions".
 *
 * A message others replied to carries its thread's summary under it (web's
 * `ThreadSummary`, R6Chat): who answered, how many, and when last. A tap
 * pushes the thread (#6979); to a screen reader it is read in the row's
 * label and is one of the row's actions.
 *
 * A message `readDrawnCard` reads draws its card in place of its words
 * (an event, a poll, a task, posted minutes, and today's other cards,
 * #7590), minutes under the note their sender typed (`minutesCardNote`), as
 * on web (`MessageCard`, R6Cards; in Bubbles on the speaker's side, not in
 * a bubble). A card's options and buttons are each their own control, so a
 * row with a card isn't one element to a screen reader: one point before
 * the card says what the row would (who sent it and when, Edited, Pinned,
 * that it mentions you, its replies) and carries the row's actions, its
 * sheet among them (#7036), then the card and reactions are read in turn.
 * Edited and Pinned are drawn on their own line under the card. An
 * announcement's `@` chips open the profile as the words' chips do.
 *
 * A chapter change in the audit log is one quiet line (`AuditLine`), as on
 * web, with the row's press-and-hold sheet and jump highlight.
 *
 * A message's photos and files sit under its words, and a GIF in their
 * place (#7570, `./message-files`; in Bubbles bare on the speaker's side,
 * not in a bubble, as web and today's phone chat draw them). A photo opens
 * the photo viewer, which the row hosts. To a screen reader they are read
 * in the row's label, and each is one of its actions.
 */
export const MessageRow = memo(function MessageRow(props: MessageRowProps) {
  // A yes to a bid in # Rush (#6561): the house's ground floor, not a message.
  const bid = props.tombstone ? null : readBidAcceptedPayload(props.message);
  if (bid) return <BidAcceptedCard payload={bid} />;
  // Chapter changes in the audit log are one quiet line, as on web.
  const audit =
    !props.tombstone && props.message.kind === "system_audit"
      ? readSystemAuditPayload(props.message)
      : null;
  if (audit)
    return (
      <AuditLine
        message={props.message}
        audit={audit}
        kit={props.kit}
        lit={props.lit}
      />
    );
  return <SentRow {...props} />;
});

type MessageRowProps = {
  message: ChatMessage;
  /** The first of a run of one sender's messages: face and name. */
  startsRun: boolean;
  /** The last of its run: Bubbles draws the face beside it. */
  endsRun: boolean;
  /** A blocked member's message, held to one line. */
  tombstone: boolean;
  kit: RowKit;
  /** A jump just landed here (#6993): lit for a moment, so the eye finds it. */
  lit?: boolean;
  /**
   * Draws the hint Frapp found in the viewer's own message (#6299, #7870):
   * the channel's timeline does, a thread's replies don't, as today.
   */
  hints?: boolean;
  /**
   * The album offer under a burst of the viewer's own photos (#6892): only
   * the burst's last row with photos gets it, from the channel's timeline.
   */
  albumOffer?: AlbumOfferKit | null;
};

/**
 * A chapter change the `#chapter-audit` mirror wrote (`kind:
 * "system_audit"` with a payload): one quiet line, who did what and to
 * which fields, then the time (`auditLineText`), web's `AuditLine` on the
 * phone, and Pinned after it when it is. The server's other notices carry
 * no payload and stay messages from Frapp.
 *
 * It is still a message: press and hold opens its sheet, where a pinned or
 * flagged entry is unpinned or unflagged, and a screen reader finds the
 * same sheet as the line's "Message actions". A jump that lands on it
 * lights it, and it stays lit while its sheet is up, as any row does.
 */
function AuditLine({
  message,
  audit,
  kit,
  lit = false,
}: {
  message: ChatMessage;
  audit: SystemAuditPayload;
  kit: RowKit;
  lit?: boolean;
}) {
  const { phrase, detail } = auditLineText(audit);
  const actor = audit.actor_user_id ? kit.nameOf(audit.actor_user_id) : null;
  // Read so the day words move when the day turns (#8536).
  useLocalDay();
  const time = formatMessageTime(message.created_at);
  const pinned = !message.is_deleted && message.is_pinned;
  const { openActions } = kit;
  const opens = !!openActions && canOpenMessageActions(message, kit.viewerId);
  const held = opens && kit.heldId === message.id;
  const hold = useMemo(
    () =>
      opens
        ? () => {
            pressHaptic();
            openActions?.(message);
          }
        : undefined,
    [opens, openActions, message],
  );
  return (
    <Pressable
      testID="audit-line"
      accessible
      onPress={dismissKeyboard}
      onLongPress={hold}
      accessibilityLabel={[
        actor ? `${actor} ${phrase}` : phrase,
        detail,
        time,
        pinned ? MESSAGE_WORDS.pinned : null,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityActions={opens ? [MESSAGE_ACTIONS_ACTION] : undefined}
      onAccessibilityAction={
        opens
          ? (event: AccessibilityActionEvent) => {
              if (event.nativeEvent.actionName === MESSAGE_ACTIONS_ACTION.name)
                openActions?.(message);
            }
          : undefined
      }
      style={[
        styles.row,
        styles.auditRow,
        lit && styles.lit,
        held && styles.held,
      ]}
    >
      <View style={styles.lead} />
      <Text style={styles.audit}>
        {emojiText(actor ? `${actor} ${phrase}` : phrase, "meta")}
        {detail ? `: ${detail}` : null}
        <Text style={styles.time}>{`  ${time}`}</Text>
        {pinned ? (
          <Text style={styles.time}>{`  ${MESSAGE_WORDS.pinned}`}</Text>
        ) : null}
      </Text>
    </Pressable>
  );
}

const SentRow = memo(function SentRow({
  message,
  startsRun,
  endsRun,
  tombstone,
  kit,
  lit = false,
  hints = false,
  albumOffer = null,
}: MessageRowProps) {
  const accent = useAccent();
  const failed = message._status === "failed";
  const sending = message._status === "pending";
  const author = kit.authorOf(message);
  // The author line's time, with its day before today (Paul, 2026-12-21),
  // read again when the day turns.
  useLocalDay();
  const time = formatMessageTime(message.created_at);
  const words = tombstone
    ? TOMBSTONE_TEXT
    : message.is_deleted
      ? MESSAGE_WORDS.deleted
      : message.content;
  const quiet = tombstone || message.is_deleted;
  const card = tombstone ? null : readDrawnCard(message);
  // Minutes draw the sender's note above their card (#7285); with none, the
  // words are the server's line for older builds, which the card says.
  const note =
    card?.kind === "minutes"
      ? minutesCardNote(message, card.payload)
      : card?.kind === "document" || card?.kind === "shared_event"
        ? card.payload.note
        : // A poll, task or event sent with words over it (#8187).
          card
          ? cardNote(message)
          : null;
  const edited = !quiet && showsEditedMarker(message);
  const chips = useMentionChips(message);
  const parsed = useMemo(
    () => (quiet ? null : parseMessageBody(message.content, chips)),
    [quiet, message.content, chips],
  );
  const links = parsed?.links;
  const actions = useMemo(
    () => (links?.length ? linkActions(links) : undefined),
    [links],
  );
  const flair = kit.flair.on && author.flair;
  const seeReactions = useSeeReactions();
  const pickReaction = usePickReaction();
  const reactions = useMemo(
    () =>
      quiet
        ? []
        : reactionEntries(
            visibleReactions(
              message.reactions ?? {},
              kit.blockState,
              kit.viewerId,
            ),
          ),
    [quiet, message.reactions, kit.blockState, kit.viewerId],
  );
  const chipsComing = quiet
    ? 0
    : reactionChipsComing(
        message.reactions ?? {},
        kit.blockState,
        kit.viewerId,
      );
  const reactionsOn = kit.canReact && message._status === "confirmed";
  // The chips end in a + where the member can react and the screen hosts
  // the picker (#6967). A message with no reactions has no chips; its
  // press-and-hold sheet adds the first, in a thread too (#7590).
  const pickHere = reactionsOn && reactions.length > 0 ? pickReaction : null;
  const { openActions } = kit;
  const opens =
    !!openActions && !tombstone && canOpenMessageActions(message, kit.viewerId);
  const held = opens && kit.heldId === message.id;
  const hold = useMemo(
    () =>
      opens
        ? () => {
            pressHaptic();
            openActions?.(message);
          }
        : undefined,
    [opens, openActions, message],
  );
  const holdFile = useMemo(
    () =>
      opens
        ? (fileId: string) => {
            pressHaptic();
            openActions?.(message, fileId);
          }
        : undefined,
    [opens, openActions, message],
  );
  // What the files' read handed up: their names for the label and actions,
  // and the photos for the viewer, which opens on `viewing`.
  const [read, setRead] = useState<readonly MessageAttachment[] | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);
  const hasFiles = !quiet && message.attachment_count > 0;
  const gif = quiet ? null : (message.gif ?? null);
  const [gifControl, setGifControl] = useState<GifControl | null>(null);
  const shownFiles = hasFiles ? read : null;
  // A row that pings the viewer wears the chapter's tint and a bar, ahead of
  // the lit and held fills, as web's does (R6Chat, #7581).
  const pinged = !tombstone && mentionsViewer(message, kit.viewerId);
  // What today's chat draws around the words (#7590): the reply's quote, a
  // forwarded copy's card, the link's card, and Pinned after the words.
  // Not over a deleted reply, which no longer says anything (#8205).
  const quoting = quiet ? null : message.reply_to_id;
  const quote = useReplyQuote(kit.quotes, quoting);
  const { jumpTo } = kit;
  const quoteOpens = !!quote?.opens;
  const openQuote = useMemo(
    () => (quoting && quoteOpens && jumpTo ? () => jumpTo(quoting) : undefined),
    [quoting, quoteOpens, jumpTo],
  );
  const forward =
    quiet || !message.forwarded_from
      ? null
      : (kit.forwardOf?.(message, kit.blockState) ?? null);
  const preview = quiet ? null : (message.link_preview ?? null);
  const pinnedHere = !quiet && message.is_pinned;
  // Whose page a tap on the name or face opens, and who a chip names.
  const { openProfile, mentionedIn } = kit;
  const profileId = tombstone ? null : (author.profileId ?? null);
  const openAuthor = useMemo(
    () => (openProfile && profileId ? () => openProfile(profileId) : undefined),
    [openProfile, profileId],
  );
  const onChip = useMemo<ChipPress | null>(
    () =>
      openProfile && mentionedIn
        ? {
            open: (handle) => {
              const id = mentionedIn(message, handle);
              return id ? () => openProfile(id) : null;
            },
            hold,
          }
        : null,
    [openProfile, mentionedIn, message, hold],
  );
  // A blocked member's row is one line: no way into their thread from it,
  // as web's row draws none.
  const replies = tombstone ? null : threadReplies(message, kit);
  const rowActions = useMemo(() => {
    const all = [
      ...(opens ? [MESSAGE_ACTIONS_ACTION] : []),
      ...(openQuote ? [GO_TO_ORIGINAL_ACTION] : []),
      ...(openAuthor ? [OPEN_PROFILE_ACTION] : []),
      ...(actions ?? []),
      ...(shownFiles ? fileActions(shownFiles) : []),
      ...(gif && gifControl ? [gifAction(gifControl)] : []),
      ...(replies ? [threadAction(replies.count)] : []),
      ...(reactionsOn ? reactionActions(reactions) : []),
      ...(pickHere ? [PICK_REACTION_ACTION] : []),
      ...(seeReactions && reactions.length > 0 ? [SEE_REACTIONS_ACTION] : []),
      ...(albumOffer ? albumOfferActions(albumOffer) : []),
    ];
    return all.length ? all : undefined;
  }, [
    opens,
    openQuote,
    openAuthor,
    actions,
    shownFiles,
    gif,
    gifControl,
    replies,
    reactionsOn,
    reactions,
    pickHere,
    seeReactions,
    albumOffer,
  ]);
  const { density } = kit;
  const bubbles = density === "bubbles";
  const compact = density === "compact";
  // Only Bubbles sides a message: the viewer's own sits right, on the accent.
  const own = bubbles && isOwnMessage(message, kit.viewerId);
  const ink = own ? { color: accent.onPrimary } : null;
  // A card still sending is dimmed (Bubbles has no bubble to dim, so the
  // card takes it) and says so to a screen reader, as web's row does: the
  // row isn't one element here, so its label isn't read.
  const cardNode = card ? (
    <View
      style={[
        styles.card,
        own && styles.cardOwn,
        bubbles && sending && styles.bubbleSending,
      ]}
    >
      <MessageCard
        message={message}
        card={card}
        kit={kit}
        onChip={onChip}
        onHold={hold}
      />
      {sending ? (
        <View
          accessible
          accessibilityLabel={MESSAGE_WORDS.sending}
          style={styles.spokenOnly}
        />
      ) : null}
    </View>
  ) : null;
  // Pinned rides the words' last line; a message with no words (a photo, a
  // GIF) says it on its own line under them instead, never in a bubble of
  // its own. A card draws in place of the words, so Edited and Pinned take
  // that line under it (`markLine`).
  const hidesWords = !!cardNode && !note;
  const wordless = !parsed || parsed.empty;
  const pinnedInline = pinnedHere && !wordless && !hidesWords;
  const editedMark =
    (edited && !hidesWords) || pinnedInline ? (
      <Text style={[styles.edited, ink]}>
        {[
          edited ? ` ${MESSAGE_WORDS.edited}` : "",
          pinnedInline ? ` ${MESSAGE_WORDS.pinned}` : "",
        ].join("")}
      </Text>
    ) : null;

  const name = (inline: boolean) => (
    <Text
      numberOfLines={inline ? undefined : 1}
      onPress={openAuthor}
      // Holding the name still opens the row's sheet (#6978).
      onLongPress={openAuthor ? hold : undefined}
      style={[
        inline ? styles.leadName : styles.name,
        author.roleColor ? { color: author.roleColor } : null,
      ]}
    >
      {author.name}
    </Text>
  );
  // Compact's lead: the clock, then the name one step above the words at
  // 700 (#6642), before the words' first line. The day stays on the day line
  // above, as web's gutter of clocks keeps it.
  const lead =
    compact && startsRun ? (
      <Text>
        <Text style={styles.time}>{formatTimeOfDay(message.created_at)} </Text>
        {name(true)}
        {flair ? (
          <>
            {" "}
            <NameFlair candles={kit.flair.candles} inline />
          </>
        ) : null}{" "}
      </Text>
    ) : null;
  const byline =
    startsRun && !compact ? (
      <View
        // A card row reads who and when from `cardSpoken` instead.
        accessibilityElementsHidden={!!card}
        importantForAccessibility={card ? "no-hide-descendants" : "auto"}
        style={[styles.byline, own && styles.bylineOwn]}
      >
        {own ? null : name(false)}
        {flair && !own ? <NameFlair candles={kit.flair.candles} /> : null}
        <Text style={styles.time}>{time}</Text>
      </View>
    ) : null;
  const drawn = parsed ? (
    // Words that draw nothing (`---`, a lone `#`) leave no empty line,
    // unless "Edited" or Compact's lead has to sit somewhere.
    parsed.empty && !editedMark && !lead ? null : (
      <MessageBody
        parsed={parsed}
        leading={lead}
        trailing={editedMark}
        onAccent={own}
        onChip={onChip}
      />
    )
  ) : (
    <Text style={[styles.body, styles.quiet, ink]}>
      {lead}
      {words}
    </Text>
  );
  const failedLine = failed ? (
    <View style={[styles.failed, own && styles.failedOwn]}>
      <Text style={styles.notSent}>
        {message._final && message._error
          ? message._error
          : MESSAGE_WORDS.notSent}
      </Text>
      {/* Refused because its module is off: only Discard (#5448). */}
      {message._final ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={MESSAGE_WORDS.retry}
          hitSlop={FAILED_REACH}
          onPress={() => kit.retry(message)}
        >
          <Text style={styles.failedAction}>{MESSAGE_WORDS.retry}</Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MESSAGE_WORDS.discard}
        hitSlop={FAILED_REACH}
        onPress={() => kit.discard(message)}
      >
        <Text style={styles.failedAction}>{MESSAGE_WORDS.discard}</Text>
      </Pressable>
    </View>
  ) : null;
  const hintLine =
    hints && !tombstone && isOwnMessage(message, kit.viewerId) ? (
      <ChatHintLine
        messageId={message.id}
        stale={message.is_deleted || !!message.edited_at}
        end={own}
      />
    ) : null;
  const reactionRowFor = (overlap: boolean) =>
    reactions.length + chipsComing > 0 ? (
      <ReactionChips
        coming={chipsComing}
        overlap={overlap}
        message={message}
        entries={reactions}
        kit={kit}
        own={own}
        enabled={reactionsOn}
        seeReactions={seeReactions}
        pickReaction={pickHere}
      />
    ) : null;
  const filesNode = hasFiles ? (
    <MessageFiles
      message={message}
      own={own}
      onRead={setRead}
      onOpenPhoto={setViewing}
      onHoldFile={holdFile}
    />
  ) : null;
  const gifNode = gif ? (
    <MessageGifTile
      gif={gif}
      own={own}
      onLongPress={hold}
      onControl={setGifControl}
    />
  ) : null;
  // Under the burst's photos, at the edge its bubble sits on (#6892).
  const offerLine = albumOffer ? (
    <AlbumOfferLine offer={albumOffer} end={own} />
  ) : null;
  const marks: string[] = [];
  if (hidesWords && edited) marks.push(MESSAGE_WORDS.edited);
  if (pinnedHere && (hidesWords || wordless)) marks.push(MESSAGE_WORDS.pinned);
  const markLine =
    marks.length > 0 ? (
      <Text
        testID="row-marks"
        // A card row says these from `cardSpoken`, so they're read once.
        accessibilityElementsHidden={!!card}
        importantForAccessibility={card ? "no-hide-descendants" : "auto"}
        style={[styles.edited, own && styles.pinnedOwn]}
      >
        {marks.join(" ")}
      </Text>
    ) : null;
  const summary = replies ? (
    <ThreadSummary message={message} replies={replies} kit={kit} own={own} />
  ) : null;
  // The face's own box, so the hat sits on the face wherever the face
  // sits in its gutter (Bubbles puts it at the foot).
  const face = openAuthor ? (
    <Pressable
      testID="row-face"
      // The row reads the name; its actions open the page (`OPEN_PROFILE`).
      accessible={false}
      onPress={openAuthor}
      onLongPress={hold}
    >
      <Face name={author.name} src={author.src} tint={author.tint} />
      {flair ? <FaceHat /> : null}
    </Pressable>
  ) : (
    <View testID="row-face">
      <Face name={author.name} src={author.src} tint={author.tint} />
      {flair ? <FaceHat /> : null}
    </View>
  );
  const extras =
    forward || preview ? (
      <>
        {forward && message.forwarded_from ? (
          <ForwardedCard
            forwarded={message.forwarded_from}
            facts={forward}
            gif={(copyGif) => (
              <MessageGifTile gif={copyGif} own={own} onLongPress={hold} />
            )}
          />
        ) : null}
        {preview ? (
          <LinkPreviewCard
            preview={preview}
            channelId={message.channel_id}
            messageId={message.id}
            onLongPress={hold}
          />
        ) : null}
      </>
    ) : null;

  const onRowAction = rowActions
    ? (event: AccessibilityActionEvent) => {
        const name = event.nativeEvent.actionName;
        if (name === MESSAGE_ACTIONS_ACTION.name) {
          openActions?.(message);
          return;
        }
        if (name === OPEN_PROFILE_ACTION.name) {
          openAuthor?.();
          return;
        }
        if (name === GO_TO_ORIGINAL_ACTION.name) {
          openQuote?.();
          return;
        }
        if (links?.length && runLinkAction(links, name)) return;
        if (name === GIF_ACTION) {
          gifControl?.toggle();
          return;
        }
        if (shownFiles) {
          const file = fileOfAction(shownFiles, name);
          if (file) {
            if (isViewableImage(file.content_type)) setViewing(file.id);
            else openChatFile(file.download_url);
            return;
          }
        }
        if (name === OPEN_THREAD_ACTION) {
          kit.openThread?.(message);
          return;
        }
        if (albumOffer && runAlbumOfferAction(albumOffer, name)) return;
        if (name === PICK_REACTION_ACTION.name) {
          pickHere?.(message.id);
          return;
        }
        if (name === SEE_REACTIONS_ACTION.name) {
          // The sheet opens on the first emoji's tab, with the rest a
          // swipe away, as a long-press on that chip would.
          const first = reactions[0];
          if (first) seeReactions?.(message.id, first.action);
          return;
        }
        runReactionAction(reactions, name, (emoji) =>
          kit.toggleReaction(message, emoji),
        );
      }
    : undefined;
  // What the row says to a screen reader. A card row isn't one element (its
  // options are each a control, and its words, quote, files and reaction
  // chips are read in turn), so it says the rest: who and when, and what
  // marks the message.
  const marked = [
    edited ? MESSAGE_WORDS.edited : null,
    pinnedHere ? MESSAGE_WORDS.pinned : null,
    pinged ? MESSAGE_WORDS.mentionsYou : null,
  ];
  const spoken = (
    card
      ? [author.name, time, ...marked, replies ? replies.spoken : null]
      : [
          author.name,
          time,
          quote
            ? MESSAGE_WORDS.replyingTo(quote.author?.name ?? null, quote.text)
            : null,
          // What is drawn, not what was typed: no marks, no task's address.
          parsed ? parsed.spoken : words,
          hasFiles ? spokenFiles(message, shownFiles) : null,
          gif ? MESSAGE_WORDS.gif(gif.title) : null,
          forward && message.forwarded_from
            ? spokenForward(message.forwarded_from, forward)
            : null,
          preview?.title ?? null,
          ...marked,
          ...reactions.map(({ emoji, users }) =>
            MESSAGE_WORDS.reactedWith(users.length, emoji),
          ),
          replies ? replies.spoken : null,
          sending ? MESSAGE_WORDS.sending : null,
          failed ? MESSAGE_WORDS.notSent : null,
        ]
  )
    .filter(Boolean)
    .join(", ");
  // A card row isn't one element (its options are each a control), so what
  // the row would say and its actions (its press-and-hold sheet among them,
  // #7036) ride one point a screen reader lands on before the card.
  const cardSpoken = card ? (
    <View
      testID="card-row-actions"
      accessible
      accessibilityLabel={spoken}
      accessibilityActions={rowActions}
      onAccessibilityAction={onRowAction}
      style={styles.spokenOnly}
    />
  ) : null;

  // Bubbles' chips ride the bubble's lower corner (#8029) when they come
  // straight under it; under a card, files or a line they sit below as in Cozy.
  const chipsOnBubble =
    bubbles &&
    reactions.length + chipsComing > 0 &&
    !!drawn &&
    !cardNode &&
    !extras &&
    !filesNode &&
    !gifNode &&
    !offerLine &&
    !markLine;
  let content: ReactNode;
  if (bubbles) {
    content = (
      <>
        {own ? null : (
          // The face's gutter is held on every row of theirs, so a stack's
          // bubbles line up; the face itself sits beside the last.
          <View style={[styles.lead, styles.leadBubbles]}>
            {endsRun ? face : null}
          </View>
        )}
        <View
          style={[styles.stack, own ? styles.stackOwn : styles.stackTheirs]}
        >
          {cardSpoken}
          {byline}
          {quote ? (
            <ReplyBubble quote={quote} onOpen={openQuote} onLongPress={hold} />
          ) : null}
          {cardNode && !note ? null : drawn ? (
            <View
              testID={own ? "bubble-own" : "bubble-theirs"}
              style={[
                styles.bubble,
                own ? { backgroundColor: accent.primary } : styles.bubbleTheirs,
                tucked(own, startsRun, endsRun),
                // A send in flight dims the bubble, not the row.
                sending && styles.bubbleSending,
                chipsOnBubble && styles.bubbleUnderChips,
              ]}
            >
              {drawn}
            </View>
          ) : null}
          {cardNode}
          {extras}
          {filesNode}
          {gifNode}
          {offerLine}
          {markLine}
          {reactionRowFor(chipsOnBubble)}
          {summary}
          {failedLine}
          {hintLine}
        </View>
      </>
    );
  } else {
    content = (
      <>
        {compact ? null : (
          <View style={styles.lead}>{startsRun ? face : null}</View>
        )}
        <View style={styles.words}>
          {cardSpoken}
          {byline}
          {/* Compact's lead rides the words' first line; a card has none,
              unless minutes carry a note, whose first line it rides. */}
          {cardNode && !note ? lead : null}
          {cardNode && !note ? null : drawn}
          {cardNode}
          {extras}
          {filesNode}
          {gifNode}
          {offerLine}
          {markLine}
          {reactionRowFor(false)}
          {summary}
          {failedLine}
          {hintLine}
        </View>
      </>
    );
    if (quote) {
      // The quote takes a line over the whole row, so its line can rise
      // from the face (Compact: the words' edge) into it, as web's (#8205).
      const anchor = compact
        ? { from: 0, to: replyAnatomy.run }
        : { from: size.face / 2, to: size.face + space[2.5] };
      content = (
        <View style={styles.quoted}>
          <ReplyLine
            quote={quote}
            from={anchor.from}
            to={anchor.to}
            onOpen={openQuote}
            onLongPress={hold}
          />
          <View style={styles.quotedRow}>{content}</View>
        </View>
      );
    }
  }

  return (
    <Pressable
      // A card's options and buttons are each their own control, so a row
      // with a card isn't one element and carries no label or actions of
      // its own: its name, card and reaction chips are read in turn. Press
      // and hold still opens its sheet.
      accessible={!card}
      // The row takes the touch now, so the list under it no longer closes
      // the keyboard on a tap: it does that itself, as it did before.
      onPress={dismissKeyboard}
      onLongPress={hold}
      accessibilityLabel={card ? undefined : spoken}
      accessibilityActions={card ? undefined : rowActions}
      onAccessibilityAction={card ? undefined : onRowAction}
      style={[
        styles.row,
        bubbles && styles.rowBubbles,
        startsRun && RUN_START[density],
        bubbles && !startsRun && styles.stacked,
        sending && !bubbles && styles.sending,
        !pinged && lit && styles.lit,
        !pinged && held && styles.held,
      ]}
    >
      {pinged ? (
        // An overlay, so the bar takes no layout room and nothing moves.
        <View
          testID="message-mentions-viewer"
          pointerEvents="none"
          style={[
            styles.pinged,
            {
              backgroundColor: accent.subtleBg,
              borderLeftColor: accent.primary,
            },
          ]}
        />
      ) : null}
      {content}
      {shownFiles ? (
        <PhotoViewer
          photos={shownFiles.filter((file) =>
            isViewableImage(file.content_type),
          )}
          openId={viewing}
          onShow={setViewing}
          onClose={closeViewer}
          sender={author.name}
          sentAt={message.created_at}
          onReply={kit.startReply ? () => kit.startReply?.(message) : undefined}
          onGoTo={kit.jumpTo ? () => kit.jumpTo?.(message.id) : undefined}
        />
      ) : null}
    </Pressable>
  );
});

/** A reply's quote, as an action on the row (the quote's tap, #8205). */
const GO_TO_ORIGINAL_ACTION = {
  name: "go-to-original",
  label: MESSAGE_WORDS.goToOriginal,
} as const;

/** The sender's page, as an action on the row (the name's tap, #3726). */
const OPEN_PROFILE_ACTION = {
  name: "open-profile",
  label: MESSAGE_WORDS.openProfileAction,
} as const;

/** A forwarded copy, read in the row's label as its card shows it. */
function spokenForward(
  copy: NonNullable<ChatMessage["forwarded_from"]>,
  facts: ForwardedFacts,
): string {
  if (copy.deleted) return `${FORWARDED_LABEL}: ${FORWARDED_ORIGINAL_DELETED}`;
  if (facts.hidden) return `${FORWARDED_LABEL}: ${facts.hidden}`;
  return `${FORWARDED_LABEL} from ${facts.author}: ${copy.content}`;
}

const FILE_ACTION = "open-file:";
const GIF_ACTION = "toggle-gif";

/** A still GIF's tap, as an action on the row. */
function gifAction(control: GifControl) {
  return {
    name: GIF_ACTION,
    label: control.playing
      ? MESSAGE_WORDS.pauseGifAction
      : MESSAGE_WORDS.playGifAction,
  };
}

/** Each photo and file as an action on the row, named as its tile is. */
function fileActions(files: readonly MessageAttachment[]) {
  return files.map((file, index) => ({
    name: `${FILE_ACTION}${index}`,
    label: MESSAGE_WORDS.openPhoto(file.filename),
  }));
}

function fileOfAction(files: readonly MessageAttachment[], name: string) {
  return name.startsWith(FILE_ACTION)
    ? files[Number(name.slice(FILE_ACTION.length))]
    : undefined;
}

const dismissKeyboard = () => Keyboard.dismiss();

/** A message's thread as its summary draws it. */
type ThreadReplies = { count: number; last: string; spoken: string };

/**
 * The thread under a message, or `null` when there is none to show: no
 * replies yet, or nowhere to open it (web draws its summary on the same
 * terms).
 */
function threadReplies(
  message: ChatMessage,
  kit: RowKit,
): ThreadReplies | null {
  const thread = message.thread;
  if (!kit.openThread || !thread || thread.reply_count <= 0) return null;
  const last = thread.last_reply_at
    ? formatLastReplyWhen(thread.last_reply_at)
    : "";
  const count = MESSAGE_WORDS.replies(thread.reply_count);
  return {
    count: thread.reply_count,
    last,
    spoken: last ? `${count}, ${MESSAGE_WORDS.lastReplyAt(last)}` : count,
  };
}

const OPEN_THREAD_ACTION = "open-thread";

/** The summary as an action on the row, named by its count as web's button is. */
function threadAction(count: number) {
  return { name: OPEN_THREAD_ACTION, label: MESSAGE_WORDS.replies(count) };
}

/**
 * The replies a message started (web's `ThreadSummary`, R6Chat): up to three
 * of who answered, how many in the chapter's colour, and when last. A press
 * pushes the thread (#6979).
 */
function ThreadSummary({
  message,
  replies,
  kit,
  own,
}: {
  message: ChatMessage;
  replies: ThreadReplies;
  kit: RowKit;
  /** The viewer's own bubble: the summary sits right, under it. */
  own: boolean;
}) {
  const accent = useAccent();
  const senders = message.thread?.recent_sender_ids.slice(0, 3) ?? [];
  return (
    <Pressable
      testID="thread-summary"
      accessibilityRole="button"
      accessibilityLabel={replies.spoken}
      hitSlop={SUMMARY_REACH}
      onPress={() => kit.openThread?.(message)}
      style={({ pressed }) => [
        styles.summary,
        own && styles.summaryOwn,
        pressed && styles.chipDown,
      ]}
    >
      <View style={styles.summaryFaces}>
        {senders.map((id, index) => (
          <View key={id} style={index > 0 && styles.summaryFaceTucked}>
            {/* Their photo, as their own rows wear it (#7602). */}
            <Face
              {...(kit.faceOf?.(id) ?? { name: kit.nameOf?.(id) ?? "" })}
              size="small"
            />
          </View>
        ))}
      </View>
      <Text numberOfLines={1} style={styles.summaryText}>
        <Text style={[styles.summaryCount, { color: accent.text }]}>
          {MESSAGE_WORDS.replies(replies.count)}
        </Text>
        {replies.last ? ` ${MESSAGE_WORDS.lastReplyAt(replies.last)}` : null}
      </Text>
    </Pressable>
  );
}

/** One emoji's reaction on a message: who reacted, in stored order. */
type ReactionEntry = {
  emoji: string;
  action: string;
  users: readonly string[];
};

/**
 * The reactions to draw, keyed by the stored action (`reaction:` and the
 * emoji) as today's chips read them; an emoji nobody holds any more is
 * left out.
 */
function reactionEntries(reactions: ChatMessage["reactions"]): ReactionEntry[] {
  return Object.entries(reactions).flatMap(([action, users]) => {
    const emoji = emojiFromActionType(action);
    return emoji && Array.isArray(users) && users.length > 0
      ? [{ emoji, action, users }]
      : [];
  });
}

const REACTION_ACTION = "reaction:";

/** The press-and-hold sheet, as an action on the row for a screen reader. */
const MESSAGE_ACTIONS_ACTION = {
  name: "message-actions",
  label: MESSAGE_MENU_WORDS.menuLabel,
};

/**
 * Who reacted, as an action on the row: the row is one element to a screen
 * reader, so the chips' long-press can't be reached on its own (#6635). A
 * card's row isn't one element, so each chip under a card carries it too.
 */
const SEE_REACTIONS_ACTION = {
  name: "see-reactions",
  label: SEE_WHO_REACTED_A11Y_LABEL,
};

/** The chips' +, as an action on the row for a screen reader (#6967). */
const PICK_REACTION_ACTION = {
  name: "pick-reaction",
  label: MESSAGE_MENU_WORDS.react,
};

/** Each chip as an action on the row, named as the chip is. */
function reactionActions(entries: readonly ReactionEntry[]) {
  return entries.map(({ emoji, users }, index) => ({
    name: `${REACTION_ACTION}${index}`,
    label: MESSAGE_WORDS.reactedWith(users.length, emoji),
  }));
}

function runReactionAction(
  entries: readonly ReactionEntry[],
  name: string,
  toggle: (emoji: string) => void,
) {
  if (!name.startsWith(REACTION_ACTION)) return;
  const entry = entries[Number(name.slice(REACTION_ACTION.length))];
  if (entry) toggle(entry.emoji);
}

/**
 * A chip is drawn 26 tall; a touch answers across 44, and a little to each
 * side so neighbours don't steal each other's taps.
 */
const CHIP_REACH = touchReach(size.chip, { sideways: space[0.5] });

/**
 * A failed message's Retry and Discard are a line of small words; a touch
 * answers across 44 (#6939), and sideways only half the 12 between them, so
 * neither takes the other's press.
 */
export const FAILED_REACH = touchReach(
  text("small", "semibold").lineHeight ?? 0,
  { sideways: space[1.5] },
);

/** The summary is drawn a small control tall; a touch answers across 44. */
const SUMMARY_REACH = touchReach(size.controlSmall);

/**
 * The reactions under a message (R6Chat, web's `Reactions`): a round chip
 * per emoji with its count, in the chapter's colour where the member's own
 * is among them. A tap adds theirs or takes it back; a long-press shows who
 * reacted where the screen hosts that sheet.
 */
function ReactionChips({
  message,
  entries,
  coming,
  kit,
  own,
  enabled,
  seeReactions,
  pickReaction,
  overlap = false,
}: {
  message: ChatMessage;
  entries: readonly ReactionEntry[];
  /** Chips that wait for the block list, drawn as bars. */
  coming: number;
  kit: RowKit;
  /** The viewer's own bubble: a wrapped line of chips sits right too. */
  own: boolean;
  /**
   * Bubbles, straight under the bubble: the chips ride its lower corner on
   * the speaker's side, overlapping it by 8 (#8029), each on an opaque base so
   * the bubble doesn't show through its tint.
   */
  overlap?: boolean;
  enabled: boolean;
  seeReactions: SeeReactions | null;
  /** Opens the emoji picker from the + after the chips; none when null. */
  pickReaction: PickReaction | null;
}) {
  const accent = useAccent();
  // Over the bubble a chip's tint sits on an opaque base of its own.
  const onBase = (key: string, chip: ReactNode) =>
    overlap ? (
      <View key={key} style={styles.chipBase}>
        {chip}
      </View>
    ) : (
      chip
    );
  return (
    <View
      testID="reaction-chips"
      style={[
        styles.reactions,
        own && styles.reactionsOwn,
        overlap && styles.reactionsOverlap,
      ]}
    >
      {entries.map(({ emoji, action, users }) => {
        const mine = !!kit.viewerId && users.includes(kit.viewerId);
        return onBase(
          action,
          <Pressable
            key={action}
            testID="reaction-chip"
            accessibilityRole="button"
            accessibilityLabel={MESSAGE_WORDS.reactedWith(users.length, emoji)}
            accessibilityState={{ selected: mine, disabled: !enabled }}
            // Who reacted is open to anyone who can see the chip, so a chip
            // that can't be toggled (a read-only channel, #6627) still takes
            // its long-press; only the tap is held still.
            disabled={!enabled && !seeReactions}
            accessibilityActions={
              seeReactions ? [SEE_REACTIONS_ACTION] : undefined
            }
            onAccessibilityAction={
              seeReactions
                ? (event: AccessibilityActionEvent) => {
                    if (
                      event.nativeEvent.actionName === SEE_REACTIONS_ACTION.name
                    )
                      seeReactions(message.id, action);
                  }
                : undefined
            }
            hitSlop={CHIP_REACH}
            onPress={
              enabled ? () => kit.toggleReaction(message, emoji) : undefined
            }
            onLongPress={
              seeReactions ? () => seeReactions(message.id, action) : undefined
            }
            style={({ pressed }) => [
              styles.chip,
              mine
                ? {
                    borderColor: accent.border,
                    backgroundColor: accent.subtleBg,
                  }
                : styles.chipOff,
              pressed && enabled && !mine && styles.chipDown,
            ]}
          >
            <Text
              style={[styles.chipLabel, mine && { color: accent.text }]}
              numberOfLines={1}
            >
              <Emoji emoji={emoji} role="meta" />
              {` ${users.length}`}
            </Text>
          </Pressable>,
        );
      })}
      {Array.from({ length: coming }, (_, chip) =>
        onBase(
          `coming:${chip}`,
          <View
            key={`coming:${chip}`}
            testID="reaction-coming"
            style={[styles.chip, styles.chipComing]}
          />,
        ),
      )}
      {pickReaction
        ? // Web's + after the chips (`SmilePlus`); Slack and WhatsApp on the
          // phone end the chips the same way. Left out, not held still, where
          // the member can't react, as web's is.
          onBase(
            "reaction-add",
            <Pressable
              testID="reaction-add"
              accessibilityRole="button"
              accessibilityLabel={MESSAGE_MENU_WORDS.react}
              hitSlop={CHIP_REACH}
              onPress={() => pickReaction(message.id)}
              style={({ pressed }) => [
                styles.chip,
                styles.chipOff,
                pressed && styles.chipDown,
              ]}
            >
              <Symbol name="react" size="small" tint={color.textMuted} />
            </Pressable>,
          )
        : null}
    </View>
  );
}

/**
 * The space above a row that starts a run, past the 2 each row's padding
 * already gives (Bubbles has none; a stacked bubble sits 2 below the one
 * above). Cozy's is the new tree's tight one (12 in all); Compact's runs sit
 * 8 apart and Bubbles' stacks 16.
 */
const RUN_START = {
  cozy: { marginTop: space[2] },
  compact: { marginTop: space[1] },
  bubbles: { marginTop: space[4] },
} as const satisfies Record<ChatDensity, { marginTop: number }>;

/**
 * A bubble's corners: round, except on the speaker's side toward a bubble
 * of the same stack, which tucks (top on a follow-on, bottom on all but the
 * last).
 */
function tucked(own: boolean, startsRun: boolean, endsRun: boolean) {
  const top = startsRun ? radius.bubble : radius.bubbleTucked;
  const bottom = endsRun ? radius.bubble : radius.bubbleTucked;
  return own
    ? { borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopLeftRadius: top, borderBottomLeftRadius: bottom };
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[0.5],
  },
  rowBubbles: { paddingVertical: 0 },
  stacked: { marginTop: space[0.5] },
  sending: { opacity: opacity.disabled },
  held: { backgroundColor: color.held },
  // Web's lit row (`fr:bg-fill-active`).
  lit: { backgroundColor: color.fillActive },
  // Web's mention row (`fr:border-l-2 fr:bg-accent-subtle-bg`); colours are the accent's.
  pinged: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderLeftWidth: 2,
  },
  lead: { width: size.face },
  auditRow: { paddingVertical: space[1] },
  audit: { ...text("meta"), color: color.textMuted, flex: 1, minWidth: 0 },
  leadBubbles: { justifyContent: "flex-end" },
  words: { flex: 1, minWidth: 0 },
  // A long name and a day's time (#8536) wrap the time under the name
  // rather than cut the name short.
  byline: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space[2],
  },
  bylineOwn: { justifyContent: "flex-end" },
  name: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  leadName: { ...text("title", "bold"), color: color.text },
  time: { ...text("small"), color: CONVERSATION_QUIET_INK },
  body: text("body"),
  quiet: { color: CONVERSATION_QUIET_INK },
  edited: { ...text("small"), color: CONVERSATION_QUIET_INK },
  pinnedOwn: { alignSelf: "flex-end" },
  quoted: { flex: 1, minWidth: 0 },
  quotedRow: { flexDirection: "row", gap: space[2.5] },
  stack: { flex: 1, minWidth: 0, gap: space[0.5] },
  stackTheirs: { alignItems: "flex-start" },
  stackOwn: { alignItems: "flex-end" },
  bubble: {
    // At most 80% of the row on the phone.
    maxWidth: "80%",
    borderRadius: radius.bubble,
    paddingHorizontal: space[3],
    paddingVertical: space[1.5],
  },
  bubbleSending: { opacity: opacity.inFlight },
  card: { alignSelf: "stretch" },
  cardOwn: { alignItems: "flex-end" },
  // Heard, not seen: a point a screen reader can land on.
  spokenOnly: {
    position: "absolute",
    width: StyleSheet.hairlineWidth,
    height: StyleSheet.hairlineWidth,
  },
  bubbleTheirs: {
    backgroundColor: color.raised,
    // Load-bearing: raised on the pane is about 1.1:1, too faint to be an
    // edge alone.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
  },
  reactions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[1.5],
    marginTop: space[1.5],
  },
  reactionsOwn: { justifyContent: "flex-end" },
  // On the bubble's lower corner, overlapping it by 8, set in from the corner's
  // curve on the speaker's side.
  reactionsOverlap: {
    marginTop: -space[2],
    paddingHorizontal: space[2],
    maxWidth: "80%",
  },
  chipBase: { borderRadius: radius.full, backgroundColor: color.raised },
  // Room under the words for the chips riding the bubble's corner.
  bubbleUnderChips: { paddingBottom: space[1.5] + space[2] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    height: size.chip,
    paddingHorizontal: space[2],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipOff: { borderColor: color.line, backgroundColor: color.fillHover },
  chipComing: {
    width: size.control,
    borderWidth: 0,
    backgroundColor: color.fillHover,
  },
  chipDown: { backgroundColor: color.fillActive },
  chipLabel: {
    ...text("meta", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[2],
    height: size.controlSmall,
    marginTop: space[1.5],
    paddingLeft: space[1],
    paddingRight: space[3],
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.fillHover,
    maxWidth: "100%",
  },
  summaryOwn: { alignSelf: "flex-end" },
  summaryFaces: { flexDirection: "row" },
  summaryFaceTucked: { marginLeft: -space[1] },
  summaryText: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  summaryCount: text("meta", "semibold"),
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginTop: space[0.5],
  },
  failedOwn: { justifyContent: "flex-end" },
  notSent: { ...text("small", "semibold"), color: color.bad },
  failedAction: { ...text("small", "semibold"), color: color.text },
});

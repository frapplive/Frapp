"use client";

import { memo, useState, type ReactNode } from "react";
import { MessageSquare, Reply, SmilePlus } from "lucide-react";
import { readSystemAuditPayload, auditLineText } from "@repo/chat-core/cards";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import {
  isCardMessage,
  messageCanStartThread,
  showsEditedMarker,
} from "@repo/chat-core/message-actions";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import {
  TOMBSTONE_STALE_TEXT,
  TOMBSTONE_TEXT,
} from "@repo/chat-core/block-copy";
import { FORWARDED_LABEL } from "@repo/chat-core/forwarded";
import { canonicalEmoji, QUICK_REACTIONS } from "@repo/chat-core/emoji-recent";
import {
  emojiFromActionType,
  reactionActionType,
  type ChatMessage,
} from "@repo/chat-core/types";
import { formatClockShort, formatTimestampFull } from "@repo/formatting";
import { size } from "@repo/theme/tokens";
import { useMentionChips } from "@repo/hooks/mention-chips";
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
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { recordEmojiUse, useQuickReactions } from "./emoji-choices";
import { EmojiPicker } from "./emoji-picker";
import { MessageBody } from "./message-body";
import { MessageFiles } from "./message-files";
import { ReadLine } from "./read-check";

/**
 * One message in a conversation (R6Chat, R6Menu, R15Messages): the sender's
 * face and name where a run of their messages starts, the words, the files,
 * the reactions and the reply count, and on hover a short toolbar whose
 * "..." opens the same menu a right click does.
 */

/** What every row of one conversation shares, made once by the pane. */
export type RowKit = {
  viewerId: string | null;
  /** The sender's name, picture and initials' colour. */
  authorOf: (message: ChatMessage) => {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
  };
  /** A person's name, for a reaction's list and a quote. */
  nameOf: (userId: string) => string;
  /** The message a reply answers, where it is loaded. */
  quoteOf: (message: ChatMessage) => { name: string; text: string } | null;
  /** The message's menu: the five rows and More (`messageMenu`). */
  menuOf: (message: ChatMessage) => readonly MenuEntry[];
  /** Reply, where the member can. */
  canReply: boolean;
  startReply: (message: ChatMessage) => void;
  /** Adds the viewer's reaction, or takes it back. */
  toggleReaction: (message: ChatMessage, emoji: string) => void;
  /** Can react: a member of a channel they can read, on a sent message. */
  canReact: boolean;
  retry: (message: ChatMessage) => void;
  discard: (message: ChatMessage) => void;
  /**
   * Opens a message's thread beside the conversation (R6Thread), where the
   * conversation has threads; `null` inside a thread, which holds none.
   */
  openThread: ((message: ChatMessage) => void) | null;
  /** Goes to a message of this conversation: a reply's quote. */
  jumpTo: (messageId: string) => void;
  /**
   * Under your last message in a one-to-one conversation, whether it was
   * read (R6DMs); `null` on every other message.
   */
  receiptOf: (message: ChatMessage) => ConversationReadStatus | null;
};

const ROW_CLASS =
  "fr:group fr:relative fr:-mx-2.5 fr:flex fr:gap-3.5 fr:rounded-control fr:px-2.5";
/** A row that pings the viewer (R6Chat): the chapter's colour, and a bar. */
const MENTION_ROW_CLASS =
  "fr:border-l-2 fr:border-accent-primary fr:bg-accent-subtle-bg";
const PLAIN_ROW_CLASS = "fr:hover:bg-fill-hover";
const HELD_ROW_CLASS = "fr:bg-fill-hover";
/** The row a jump landed on, for a moment: a link, a pin, a search hit. */
const LIT_ROW_CLASS = "fr:bg-fill-active";
const TOOLBAR_CLASS =
  "fr:absolute fr:-top-4 fr:right-2 fr:z-sticky fr:flex fr:items-center fr:gap-0.5 fr:rounded-button fr:border fr:border-line fr:bg-float fr:p-0.5 fr:shadow-bar";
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
  tombstone,
  stale,
  lit = false,
  kit,
}: {
  message: ChatMessage;
  /** The first of a run of one sender's messages: face and name. */
  startsRun: boolean;
  /** A message from a member the viewer blocked: one quiet line. */
  tombstone: boolean;
  /** Blocked when it was read, and since unblocked. */
  stale?: boolean;
  /** A jump just landed here: lit for a moment, so the eye finds it. */
  lit?: boolean;
  kit: RowKit;
}) {
  if (tombstone) {
    return (
      <div role="listitem" className={cn(ROW_CLASS, "fr:py-1")}>
        <span className="fr:w-face-large fr:shrink-0" />
        <p className="fr:m-0 fr:text-meta fr:text-text-faint fr:italic">
          {stale ? TOMBSTONE_STALE_TEXT : TOMBSTONE_TEXT}
        </p>
      </div>
    );
  }
  const audit = readSystemAuditPayload(message);
  if (audit) return <AuditLine message={message} kit={kit} />;
  return (
    <SentMessage message={message} startsRun={startsRun} lit={lit} kit={kit} />
  );
});

function SentMessage({
  message,
  startsRun,
  lit,
  kit,
}: {
  message: ChatMessage;
  startsRun: boolean;
  lit: boolean;
  kit: RowKit;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // The toolbar's picker and the one after the reactions each open alone.
  const [picking, setPicking] = useState(false);
  const [pickingMore, setPickingMore] = useState(false);
  const chips = useMentionChips(message);
  const author = kit.authorOf(message);
  const entries = kit.menuOf(message);
  const quote = message.reply_to_id ? kit.quoteOf(message) : null;
  const confirmed = message._status === "confirmed";
  const failed = message._status === "failed";
  const receipt = kit.receiptOf(message);
  const mentionsViewer =
    !!kit.viewerId &&
    !message.is_deleted &&
    message.mentions.includes(kit.viewerId);
  const held = menuOpen || picking || pickingMore;
  const time = formatClockShort(message.created_at);
  const fullTime = formatTimestampFull(message.created_at) ?? undefined;
  const showToolbar = confirmed && !message.is_deleted;
  const wordsState: keyof typeof WORDS_STATE_CLASSES =
    confirmed || failed ? "settled" : "sending";

  const row = (
    <div
      role="listitem"
      data-message-id={message.id}
      className={cn(
        ROW_CLASS,
        startsRun ? "fr:mt-2 fr:py-1.5" : "fr:py-0.5",
        mentionsViewer
          ? MENTION_ROW_CLASS
          : lit
            ? LIT_ROW_CLASS
            : held
              ? HELD_ROW_CLASS
              : PLAIN_ROW_CLASS,
      )}
    >
      {startsRun ? (
        <Face
          name={author.name}
          src={author.src}
          tint={author.tint}
          size="large"
          className="fr:mt-0.5"
        />
      ) : (
        <span className="fr:w-face-large fr:shrink-0" />
      )}
      <div className="fr:min-w-0 fr:flex-1">
        {quote ? (
          <button
            type="button"
            onClick={() =>
              message.reply_to_id && kit.jumpTo(message.reply_to_id)
            }
            className={cn(
              "fr:flex fr:max-w-full fr:cursor-pointer fr:items-center fr:gap-2 fr:border-0 fr:border-l-2 fr:border-line-strong fr:bg-transparent fr:py-0 fr:pr-0 fr:pl-2 fr:text-left fr:text-meta fr:text-text-muted",
              FOCUS_CLASS,
            )}
          >
            <span className="fr:shrink-0 fr:font-semibold fr:text-text">
              {quote.name}
            </span>
            <span className="fr:truncate">
              <EmojiText text={quote.text} />
            </span>
          </button>
        ) : message.reply_to_id ? (
          <p className="fr:m-0 fr:border-l-2 fr:border-line-strong fr:pl-2 fr:text-meta fr:text-text-faint">
            {MESSAGE_WORDS.originalNotLoaded}
          </p>
        ) : null}
        {startsRun ? (
          <div className="fr:flex fr:items-baseline fr:gap-2">
            <span className="fr:truncate fr:text-body fr:font-semibold">
              {author.name}
            </span>
            <HoverWord word={fullTime}>
              <time
                dateTime={message.created_at}
                className="fr:shrink-0 fr:text-small fr:text-text-faint"
              >
                {time}
              </time>
            </HoverWord>
          </div>
        ) : null}
        <div
          className={cn(
            "fr:text-body fr:break-words fr:whitespace-pre-wrap",
            WORDS_STATE_CLASSES[wordsState],
          )}
        >
          <Words message={message} chips={chips} />
          {showsEditedMarker(message) ? (
            <span className="fr:ml-1.5 fr:text-small fr:text-text-faint">
              {MESSAGE_WORDS.edited}
            </span>
          ) : null}
          {message._status === "pending" ? (
            <span className="fr:sr-only">{MESSAGE_WORDS.sending}</span>
          ) : null}
        </div>
        {message.attachment_count > 0 ? (
          <MessageFiles message={message} confirmed={confirmed} />
        ) : null}
        {message.gif ? <Gif gif={message.gif} /> : null}
        <Reactions
          message={message}
          kit={kit}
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
              {MESSAGE_WORDS.notSent}
            </span>
            <Button
              size="small"
              variant="quiet"
              onClick={() => kit.retry(message)}
            >
              {MESSAGE_WORDS.retry}
            </Button>
            <Button
              size="small"
              variant="quietDanger"
              onClick={() => kit.discard(message)}
            >
              {MESSAGE_WORDS.discard}
            </Button>
          </div>
        ) : null}
        {receipt ? <ReadLine status={receipt} /> : null}
      </div>
      {showToolbar ? (
        <div
          className={cn(
            TOOLBAR_CLASS,
            held ? TOOLBAR_SHOWN_CLASS : TOOLBAR_HIDDEN_CLASS,
          )}
        >
          {kit.canReact ? (
            <QuickReactions message={message} kit={kit} />
          ) : null}
          {kit.canReact ? (
            <EmojiPicker
              open={picking}
              onOpenChange={setPicking}
              side="bottom"
              countsPick={false}
              onPick={(emoji) => reactWith(kit, message, emoji)}
              trigger={
                <IconButton label={MESSAGE_MENU_WORDS.react} size="small">
                  <SmilePlus aria-hidden="true" />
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
              <Reply aria-hidden="true" />
            </IconButton>
          ) : null}
          {kit.openThread && opensThread(message) ? (
            <IconButton
              label={MESSAGE_MENU_WORDS.replyInThread}
              size="small"
              onClick={() => kit.openThread?.(message)}
            >
              <MessageSquare aria-hidden="true" />
            </IconButton>
          ) : null}
          <MoreMenu
            label={MESSAGE_MENU_WORDS.menuLabel}
            entries={entries}
            size="small"
            onOpenChange={setMenuOpen}
          />
        </div>
      ) : null}
    </div>
  );
  return showToolbar && entries.length > 0 ? (
    <ContextMenu entries={entries} label={MESSAGE_MENU_WORDS.menuLabel}>
      {row}
    </ContextMenu>
  ) : (
    row
  );
}

/**
 * The words of a message: its text, a card's one line, or "Deleted". A
 * pinned message is drawn whole with these too (R15Messages).
 */
export function Words({
  message,
  chips,
}: {
  message: ChatMessage;
  chips: (token: string) => boolean;
}) {
  if (message.is_deleted) {
    return <span className="fr:text-text-faint">{MESSAGE_WORDS.deleted}</span>;
  }
  if (isCardMessage(message)) {
    return (
      <span className="fr:text-text-muted">
        <EmojiText text={replyPreviewText(message)} />
      </span>
    );
  }
  const copy = message.forwarded_from;
  return (
    <>
      {message.content.trim() ? (
        <MessageBody content={message.content} chips={chips} />
      ) : null}
      {copy && !copy.deleted && !copy.sender_blocked ? (
        <span className="fr:mt-1 fr:block fr:border-l-2 fr:border-line-strong fr:pl-3">
          <span className="fr:block fr:text-small fr:text-text-faint">
            {FORWARDED_LABEL}
          </span>
          <MessageBody content={copy.content} chips={chips} />
        </span>
      ) : null}
    </>
  );
}

/** Chapter changes in the audit log: one quiet line, as today's chat has. */
function AuditLine({ message, kit }: { message: ChatMessage; kit: RowKit }) {
  const payload = readSystemAuditPayload(message);
  if (!payload) return null;
  const { phrase, detail } = auditLineText(payload);
  const actor = payload.actor_user_id
    ? kit.nameOf(payload.actor_user_id)
    : null;
  return (
    <div role="listitem" className={cn(ROW_CLASS, "fr:py-1")}>
      <span className="fr:w-face-large fr:shrink-0" />
      <p className="fr:m-0 fr:min-w-0 fr:text-meta fr:text-text-muted">
        {actor ? `${actor} ${phrase}` : phrase}
        {detail ? `: ${detail}` : null}
        <span className="fr:ml-2 fr:text-small fr:text-text-faint">
          {formatClockShort(message.created_at)}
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
 * `emoji` in the spelling the message's chips and the quick row already use:
 * the catalogue spells thumbs up `👍️` and the chips `👍`, and reactions are
 * keyed by the exact string, so a pick must join the chip already there.
 */
function spellingFor(message: ChatMessage, emoji: string): string {
  const inUse = Object.keys(message.reactions).flatMap((action) => {
    const used = emojiFromActionType(action);
    return used ? [used] : [];
  });
  return canonicalEmoji(emoji, [...inUse, ...QUICK_REACTIONS]);
}

/**
 * Reacts with `emoji`, or takes the member's own back. Only an add counts
 * toward the member's frequent emoji: toggling one off and on again
 * mustn't climb it up their quick row.
 */
function reactWith(kit: RowKit, message: ChatMessage, emoji: string) {
  const spelled = spellingFor(message, emoji);
  const reactors = message.reactions[reactionActionType(spelled)] ?? [];
  if (!kit.viewerId || !reactors.includes(kit.viewerId)) {
    recordEmojiUse(spelled);
  }
  kit.toggleReaction(message, spelled);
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
      className="fr:flex fr:items-center fr:gap-0.5"
      onPointerLeave={() => setHeld(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(null);
      }}
    >
      {quick.map((emoji) => (
        <IconButton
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

/** The reactions under a message (R6Chat): tap one to add yours or take it back. */
function Reactions({
  message,
  kit,
  picking,
  onPickingChange,
}: {
  message: ChatMessage;
  kit: RowKit;
  picking: boolean;
  onPickingChange: (open: boolean) => void;
}) {
  // Keyed by the stored action (`reaction:` and the emoji), as today's chips read them.
  const entries = Object.entries(message.reactions).flatMap(
    ([action, users]) => {
      const emoji = emojiFromActionType(action);
      return emoji && users.length > 0 ? [[emoji, users] as const] : [];
    },
  );
  if (entries.length === 0) return null;
  return (
    <div className="fr:mt-1.5 fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
      {entries.map(([emoji, users]) => {
        const mine = !!kit.viewerId && users.includes(kit.viewerId);
        return (
          <HoverWord
            key={emoji}
            word={users.map((id) => kit.nameOf(id)).join(", ")}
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
          </HoverWord>
        );
      })}
      {kit.canReact ? (
        <EmojiPicker
          open={picking}
          onOpenChange={onPickingChange}
          side="bottom"
          align="start"
          countsPick={false}
              onPick={(emoji) => reactWith(kit, message, emoji)}
          trigger={
            <IconButton label={MESSAGE_MENU_WORDS.react} size="small">
              <SmilePlus aria-hidden="true" />
            </IconButton>
          }
        />
      ) : null}
    </div>
  );
}

/**
 * Whether a message opens a thread: one that already has replies, or one
 * that can start one (`messageCanStartThread`: not a reply inside a thread,
 * not deleted, not imported). The menu and the toolbar offer the same.
 */
export function opensThread(message: ChatMessage): boolean {
  if (message._status !== "confirmed" || message.thread_root_id) return false;
  return (
    (message.thread?.reply_count ?? 0) > 0 || messageCanStartThread(message)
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
  const thread = message.thread;
  if (!thread) return null;
  const last = thread.last_reply_at
    ? formatClockShort(thread.last_reply_at)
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
          <Face
            key={id}
            name={kit.nameOf(id)}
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

function Gif({ gif }: { gif: NonNullable<ChatMessage["gif"]> }): ReactNode {
  // Held to the lone photo's box at its own shape, so the list doesn't jump
  // as it loads.
  const scale = Math.min(
    1,
    size.photoAlone / Math.max(gif.width, gif.height, 1),
  );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a GIF provider's URL; Next's image optimiser doesn't take animated GIFs.
    <img
      src={gif.url}
      alt={gif.title}
      width={Math.round(gif.width * scale)}
      height={Math.round(gif.height * scale)}
      className="fr:mt-1.5 fr:block fr:rounded-tile"
    />
  );
}

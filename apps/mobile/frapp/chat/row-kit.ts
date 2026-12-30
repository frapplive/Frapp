import type { BlockState } from "@repo/chat-core/blocks";
import type { ForwardedFacts } from "./forwarded-card";
import type { DrawnAuthor } from "@repo/hooks/chat-checks";
import type { ReplyQuotes } from "@repo/hooks/reply-quotes";
import type { ChatDensity } from "@repo/chat-core/density";
import type { MessageFlagView } from "@repo/chat-core/flags";
import type { HolidayFlair } from "@repo/chat-core/holiday-flair";
import type { ChatMessage } from "@repo/chat-core/types";
import type { ChapterTagProps } from "@repo/ui/phone/chapter-tag";
import type { View } from "react-native";

/** What every row of one conversation shares, made once by the screen. */
export type RowKit = {
  viewerId: string | null;
  /**
   * How the conversation draws its rows (`useChatDensity`): this phone's
   * pick, or the channel's own, or Cozy in an Always-formal channel.
   */
  density: ChatDensity;
  /**
   * The sender's name, picture and initials' colour, and the colour of the
   * role that marks their name (`roleColorFor`: their highest-ranked
   * coloured role, already checked for contrast), or `null` for the plain
   * text colour. `flair` is false for a post no member wrote.
   */
  authorOf: (message: ChatMessage) => {
    name: string;
    /** A photo's address, or Frapp's crest (a bundled image). */
    src: string | number | null;
    tint: { fill: string; text: string } | null;
    roleColor: string | null;
    flair: boolean;
    /**
     * Whose page a tap on the name or face opens (`authorProfileUserId`):
     * no one for Frapp's own posts, an imported author or someone who left.
     */
    profileId?: string | null;
    /** Between chapters: the chapter they speak for, and their job there. */
    tag?: ChapterTagProps | null;
  };
  /**
   * Told each author's name as a row draws it, its own and the one in a
   * reply's quote, until what it returns is called: the conversation checks
   * them (`conversation-checks.ts`). Not a `quiet` row's. Left out where
   * nothing checks (a thread).
   */
  nameDrawn?: (name: DrawnAuthor) => () => void;
  /** Opens a member's card (#3726): a name, a face or an `@` chip. */
  openProfile?: ((userId: string) => void) | null;
  /** Who an `@` chip in the message names (`mentionedUserId`). */
  mentionedIn?: (message: ChatMessage, handle: string) => string | null;
  /** A forwarded copy's author, channel and block-list placeholder (#4864). */
  forwardOf?: (
    message: ChatMessage,
    blockState: BlockState,
  ) => ForwardedFacts | null;
  /** The flag a member put on a message, and who (#3921). */
  flagOf?: (
    message: ChatMessage,
    blockState: BlockState,
  ) => MessageFlagView | null;
  /**
   * The quotes of the messages replies answer (`useReplyQuotes`, #8205),
   * each row reading its own; a thread holds none, so it has none.
   */
  quotes?: ReplyQuotes<string | number>;
  /**
   * Goes to a message of this conversation, reading back for one that isn't
   * loaded: a reply's quote (#8205), as web's. Left out where the screen
   * can't (a thread).
   */
  jumpTo?: (messageId: string) => void;
  /**
   * Stages a reply to the message above the composer, where the member can
   * reply: a photo viewer's Reply (#8280). Left out where the screen can't.
   */
  startReply?: ((message: ChatMessage) => void) | null;
  /** The Holiday season's flair, read once for the conversation. */
  flair: HolidayFlair;
  /**
   * `false` where a link in the words is only words: a message from someone the
   * member hasn't agreed to hear from.
   */
  links?: false;
  /**
   * Whether the member can react here: not where they can't post (a
   * read-only or archived channel, the audit log), as on web.
   */
  canReact: boolean;
  /**
   * The viewer's block list as the thread reads it (`useThreadBlockList`):
   * a blocked member's reaction is never drawn, and while the list is
   * loading only the viewer's own are (`visibleReactions`).
   */
  blockState: BlockState;
  /** Adds the member's reaction with `emoji`, or takes theirs back. */
  toggleReaction: (message: ChatMessage, emoji: string) => void;
  retry: (message: ChatMessage) => void;
  discard: (message: ChatMessage) => void;
  /**
   * Opens the menu of a message held down (`MessageMenu`, #6978), on a
   * row that offers one (`canOpenMessageActions`). Left out where the screen
   * hosts none. `row` is the row's own view, which the menu opens beside.
   * `fileId` is the file it was held on, for Copy Image (#8634).
   *
   * Which message is held is never in this kit: every row reads the kit, so
   * the whole conversation would be drawn again before the menu could open.
   */
  openActions?: (
    message: ChatMessage,
    row: View | null,
    fileId?: string,
  ) => void;
  /**
   * A person's name by id: the faces on a thread's summary and a card's,
   * and whom a task is for now.
   */
  nameOf: (userId: string) => string;
  /**
   * A person's face by id, for who answered a thread: their photo, or their
   * initials on their own tint (#7602). Left out where no row draws one.
   */
  faceOf?: (userId: string) => {
    name: string;
    src: string | number | null;
    tint: { fill: string; text: string } | null;
  };
  /**
   * Opens a message's thread, pushed over the conversation (#6979). Absent
   * where threads aren't offered (a direct conversation, the audit log) and
   * inside a thread, where a reply holds no thread of its own.
   */
  openThread?: ((message: ChatMessage) => void) | null;
  /**
   * Answers a card: a poll's vote (`useChatChannel().act`). `null`
   * where no card may be answered: the audit log.
   */
  act:
    | ((
        message: ChatMessage,
        actionType: string,
        payload: Record<string, unknown>,
      ) => void)
    | null;
  /**
   * Who can read the conversation (`useConversationReaders`), for a poll's
   * "24 of 47 voted" and who hasn't answered a Find a time; `null` while
   * that isn't known.
   */
  readerIds: readonly string[] | null;
  /**
   * Makes a Find a time's event at one of its times (#6335): New event
   * pushed over the conversation, filled in from the card, which links the
   * event once it is made. Left out where nothing opens it.
   */
  scheduleFindTime?: ((message: ChatMessage, optionId: string) => void) | null;
};

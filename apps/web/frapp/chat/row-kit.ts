import type { ViewerImage } from "@repo/chat-core/attachments";
import {
  type ChatDensity,
  DEFAULT_CHAT_DENSITY,
} from "@repo/chat-core/density";
import type { MessageFlagView } from "@repo/chat-core/flags";
import type { FormPageView } from "@repo/chat-core/forms";
import type { HolidayFlair } from "@repo/chat-core/holiday-flair";
import type { ChatMessage, ReactionState } from "@repo/chat-core/types";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import type { ReplyQuotes } from "@repo/hooks/reply-quotes";
import type { ChapterTagProps } from "@repo/ui/web/chapter-tag";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { ForwardedFacts } from "./forwarded-card";

/** What the channel's next meeting hands rows that may show an agenda line. */
type RowAgendaKit = {
  meeting: ChannelMeetingEvent;
  onAdd: (message: ChatMessage) => void;
  onOpen: () => void;
};

/** What every row of one conversation shares, made once by the pane. */
export type RowKit = {
  viewerId: string | null;
  /**
   * How the conversation draws its rows (`useChatDensity`): this browser's
   * pick, or the channel's own, or Cozy in an Always-formal channel. Left
   * out, Cozy.
   */
  density?: ChatDensity;
  /**
   * The sender's name, picture and initials' colour; the colour of their
   * highest coloured role for the name (#7189), and who a press on the name
   * or face opens (`authorProfileUserId`: no one for Frapp's own posts, an
   * imported author or someone who left).
   */
  authorOf: (message: ChatMessage) => {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
    /** Left out where nothing paints it: the pinned list's rows. */
    roleColor?: string | null;
    profileId?: string | null;
    /** A member wrote it, so it wears the season's flair: never the system. */
    flair?: boolean;
    /** Between chapters: the chapter they speak for, and their job there. */
    tag?: ChapterTagProps | null;
  };
  /**
   * The Holiday season's flair, read once for the conversation (#6919).
   * Left out where no row draws it: the pinned and search lists.
   */
  flair?: HolidayFlair;
  /**
   * Opens a member's card beside what was pressed (#3726,
   * `directory/member-popout.tsx`): a name, a face or an `@` chip. `null` where
   * nothing opens.
   */
  openProfile: ((userId: string, anchor: HTMLElement) => void) | null;
  /** Who an `@` chip in the message names (`mentionedUserId`). */
  mentionedIn: (message: ChatMessage, handle: string) => string | null;
  /** A forwarded copy's author, channel and block-list placeholder. */
  forwardOf: (message: ChatMessage) => ForwardedFacts | null;
  /** A person's name, for a reaction's list and a quote. */
  nameOf: (userId: string) => string;
  /**
   * A person's face by id, for who answered a thread: their photo, or their
   * initials on their own tint. Left out where no row draws one.
   */
  faceOf?: (userId: string) => {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
  };
  /**
   * The message's reactions after the viewer's block list
   * (`visibleReactions`, #2632): what its chips count and name.
   */
  reactionsOf: (message: ChatMessage) => ReactionState;
  /** The chips that wait for the block list (`reactionChipsComing`). */
  reactionsComing?: (message: ChatMessage) => number;
  /**
   * The quotes of the messages replies answer (`useReplyQuotes`, #8205),
   * each row reading its own; a thread's replies answer none, so it has none.
   */
  quotes?: ReplyQuotes;
  /**
   * The message's menu: the five rows and More (`messageMenu`). `photos` are
   * the message's photos where its row has read them, for Download (#7567);
   * `pressedFileId` the file it was opened on, for Copy Image (#8634).
   */
  menuOf: (
    message: ChatMessage,
    photos?: readonly ViewerImage[],
    pressedFileId?: string | null,
  ) => readonly MenuEntry[];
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
   * Sends a `/points` whose answer was lost again, as the same request, so
   * the points are never given twice (#8592). Settles once it has an answer.
   * `null` inside a thread, which no command posts to.
   */
  replay: ((message: ChatMessage) => Promise<void>) | null;
  /**
   * Opens a message's thread beside the conversation (R6Thread), where the
   * conversation has threads; `null` inside a thread, which holds none.
   */
  openThread: ((message: ChatMessage) => void) | null;
  /**
   * Goes to a message of this conversation, reading back for one that isn't
   * loaded: a reply's quote.
   */
  jumpTo: (messageId: string) => void;
  /**
   * The flag a member put on the message (#3921, `messageFlagView`), drawn
   * after its words: "Important · flagged by Sam". Absent: none drawn.
   */
  flagOf?: (message: ChatMessage) => MessageFlagView | null;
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
   * Makes a Find a time's event at one of its times (#6335, #7590): New
   * event beside the conversation, filled in from the card, which links the
   * event once it is made. Absent or `null` where nothing opens it.
   */
  scheduleFindTime?: ((message: ChatMessage, optionId: string) => void) | null;
  /**
   * Who can read the conversation (`useConversationReaders`), for a poll's
   * "24 of 47 voted" and who hasn't answered a Find a time; `null` while
   * that isn't known.
   */
  readerIds: readonly string[] | null;
  /**
   * The channel's next meeting context for rows eligible for an agenda offer
   * or already on the agenda, so only those rows subscribe to the 30s clock.
   */
  agenda?: RowAgendaKit | null;
  /**
   * Opens a form card's form to answer, in the pane beside the conversation
   * (#7590 part 3b), or its creator's Responses, in the middle. Absent where
   * nothing hosts it, and the card then offers neither.
   */
  openForm?: ((message: ChatMessage, view: FormPageView) => void) | null;
  /**
   * Nothing in the words opens: a request's links wait until it is accepted.
   * Left out, they do.
   */
  links?: false;
};

/** The density a row draws in: Cozy where none is set. */
export const densityOf = (kit: RowKit): ChatDensity =>
  kit.density ?? DEFAULT_CHAT_DENSITY;

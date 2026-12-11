import type { ViewerImage } from "@repo/chat-core/attachments";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import type { MessageFlagView } from "@repo/chat-core/flags";
import type { ChatMessage, ReactionState } from "@repo/chat-core/types";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import type { MenuEntry } from "../ui/menu";
import type { AgendaOfferKit } from "./agenda-offer";
import type { AlbumOfferKit } from "./album-offer";
import type { ForwardedFacts } from "./forwarded-card";

/** What the channel's next meeting hands rows that may show an agenda line. */
export type RowAgendaKit = {
  meeting: ChannelMeetingEvent;
  onAdd: (message: ChatMessage) => void;
  onOpen: () => void;
};

/** What every row of one conversation shares, made once by the pane. */
export type RowKit = {
  viewerId: string | null;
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
  };
  /**
   * Opens a member's profile beside the conversation (#3726): a press on a
   * name, a face or an `@` chip. `null` where nothing opens.
   */
  openProfile: ((userId: string) => void) | null;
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
  /** The message a reply answers, where it is loaded. */
  quoteOf: (message: ChatMessage) => { name: string; text: string } | null;
  /** Formats a reply's already-resolved parent message into its quote. */
  quoteFor?: (parent: ChatMessage) => { name: string; text: string };
  /**
   * The message's menu: the five rows and More (`messageMenu`). `photos` are
   * the message's photos where its row has read them, for Download (#7567).
   */
  menuOf: (
    message: ChatMessage,
    photos?: readonly ViewerImage[],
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
  /**
   * The flag a member put on the message (#3921, `messageFlagView`), drawn
   * after its words: "Important · flagged by Sam". Absent: none drawn.
   */
  flagOf?: (message: ChatMessage) => MessageFlagView | null;
  /**
   * Answers a card: a poll's vote (`useChatChannel().act`, ADR-11). `null`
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
   * How many can read the conversation, for a poll's "24 of 47 voted";
   * `null` while that isn't known.
   */
  memberCount: number | null;
  /**
   * The album offer under the last message of a burst of your own photos
   * (#6462); `null` on every other message, and everywhere but a channel's
   * own conversation.
   */
  albumOfferOf: (message: ChatMessage) => AlbumOfferKit | null;
  /**
   * What a row says under a message about the channel's next meeting
   * (#7689): the offer to add it to the agenda, or that it is on it. `null`
   * on every other message, and outside a channel's own conversation.
   */
  agendaOfferOf?: (message: ChatMessage) => AgendaOfferKit | null;
  /**
   * The channel's next meeting context for rows eligible for an agenda offer
   * or already on the agenda, so only those rows subscribe to the 30s clock.
   */
  agenda?: RowAgendaKit | null;
};

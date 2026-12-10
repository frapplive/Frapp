import type { ViewerImage } from "@repo/chat-core/attachments";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import type { ChatMessage, ReactionState } from "@repo/chat-core/types";
import type { MenuEntry } from "../ui/menu";
import type { AlbumOfferKit } from "./album-offer";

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
  /**
   * The message's reactions after the viewer's block list
   * (`visibleReactions`, #2632): what its chips count and name.
   */
  reactionsOf: (message: ChatMessage) => ReactionState;
  /** The message a reply answers, where it is loaded. */
  quoteOf: (message: ChatMessage) => { name: string; text: string } | null;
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
};

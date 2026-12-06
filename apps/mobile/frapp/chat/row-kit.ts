import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatDensity } from "@repo/chat-core/density";
import type { ChatMessage } from "@repo/chat-core/types";
import type { Flair } from "./flair";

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
    src: string | null;
    tint: { fill: string; text: string } | null;
    roleColor: string | null;
    flair: boolean;
  };
  /** The Holiday season's flair, read once for the conversation. */
  flair: Flair;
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
  /** A person's name, for a card's faces and whom a task is for now. */
  nameOf: (userId: string) => string;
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
};

import { type MentionPick } from '@repo/validation';
import type {
  ChatChannel,
  ChatForwardedMessage,
  ChatMessageKind,
  ChannelType,
} from '#domain/entities/chat.entity';
import { type EnabledModules } from './module-gate';
import { type SendMessageAttachmentInput } from './chat-attachment.service';
import { type MessageGif } from './gif.service';

export interface CreateChannelInput {
  chapter_id: string;
  name: string;
  description?: string | null;
  type: ChannelType;
  /** `undefined` copies the category's list; `null` is everyone (#3722). */
  who_can_see?: string[] | null;
  /** `undefined` copies the category's list; `null` is everyone who can see it. */
  who_can_post?: string[] | null;
  category_id?: string | null;
  display_locked?: boolean;
  /** Pre-#3722 fields, refused when they would change access. */
  required_permissions?: string[] | null;
  is_read_only?: boolean;
}

export interface UpdateChannelInput extends Partial<
  Pick<
    ChatChannel,
    | 'name'
    | 'description'
    | 'category_id'
    | 'default_notification_level'
    | 'is_default'
    | 'activity_excluded'
  >
> {
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
  /** Copy the category's lists, so the channel matches it again. */
  match_category_access?: boolean;
  /** Pre-#3722 fields, refused when they would change access. */
  required_permissions?: string[] | null;
  is_read_only?: boolean;
}

export interface CreateDmInput {
  chapter_id: string;
  member_ids: string[];
}

export interface SendMessageInput {
  chapter_id: string;
  channel_id: string;
  sender_id: string;
  content: string;
  /** Files uploaded to the `chat` bucket that belong to this message. */
  attachments?: SendMessageAttachmentInput[] | null;
  /** Client-generated idempotency key; reused on retry. */
  client_message_id?: string | null;
  /** Extended hot-path kind (Chunk 02); defaults to `text` when absent. */
  kind?: ChatMessageKind | null;
  /** Inline card payload for rich kinds. */
  payload?: Record<string, any> | null;
  reply_to_id?: string | null;
  /**
   * Post as a reply inside this message's thread (#3785) instead of the
   * timeline. The root must be a timeline message in the same channel.
   */
  thread_root_id?: string | null;
  metadata?: Record<string, any>;
  /**
   * Set only by the route a person sends from. A send also carries forwards,
   * scheduled messages and every feature's cards, none of which exist in a
   * conversation between chapters, so without this one is not found.
   */
  between?: true;
  /**
   * A GIF from the picker (#4631), already checked by `GifService.messageGif`.
   * Stored as the server's own `metadata.gif`; the message has no text and no
   * files.
   */
  gif?: MessageGif | null;
  /**
   * The members the composer's `@` picker wrote into `content` (#3835): a
   * token spelling a picked label reaches that member or nobody. Stored as
   * the server's own `metadata.mention_picks`, so an edit reads the body the
   * same way.
   */
  mention_picks?: readonly MentionPick[] | null;
  /**
   * The chapter's `enabled_modules`, as `ChapterGuard` read it. Required on a
   * client send: it is what refuses a card kind whose module is off
   * (`MODULE_GATED_KINDS`). Absent or `null` reads as every module on,
   * the same as a chapter with no toggles stored.
   */
  enabled_modules?: EnabledModules;
  /**
   * Internal-only: set by trusted server callers (e.g. `PointsService` posting
   * a `points` card after a committed ledger write) to bypass the
   * server-originated-kind guard. Never present on `SendMessageDto`, so a
   * client request can never set it.
   */
  system_originated?: boolean;
  /**
   * Who may post a role picker and what it may list (#4958), checked by the
   * caller that can read roles (`RbacService.assertMayPostRolePicker`, passed
   * by `ChatController.sendMessage`). Called with the card's normalized role
   * ids after the replay check, so a picker that already committed is
   * answered as a duplicate even if a role was unmarked since. A
   * `role_picker` send without it is refused.
   */
  assertRolePicker?: (roleIds: readonly string[]) => Promise<void>;
  /**
   * Internal-only: the copy `forwardMessage` built of the message being
   * forwarded (#4864). Never on `SendMessageDto`, so a client can't claim a
   * copy of something it never read. With it, `content` (the forwarder's
   * comment) may be empty.
   */
  forwarded_from?: ChatForwardedMessage | null;
}

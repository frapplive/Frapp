import { Inject, Injectable, Logger } from '@nestjs/common';
import { type MentionPick } from '@repo/validation';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import type {
  ChatForwardedMessage,
  ChatMessage,
} from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { type MaskedChatMessage } from './chat-block-mask';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { storedGifOf } from './gif.service';
import { attachmentCountOf, ChatSendService } from './chat-send.service';
import { ChatMessageReadService } from './chat-message-read.service';
import { InvalidInputError } from '#domain/errors/domain-error';

/** Forwards a message: a copy of it, sent to another channel under the forwarder's name. */
@Injectable()
export class ChatForwardService {
  private readonly logger = new Logger(ChatForwardService.name);

  constructor(
    private readonly channelAccess: ChannelAccessService,
    // A forward's copy names the original's author as they were then (#4864).
    @Inject(USER_REPOSITORY)
    private readonly users: IUserRepository,
    private readonly chatMessageReads: ChatMessageReadService,
    private readonly chatSends: ChatSendService,
  ) {}

  /**
   * Forward one message to one channel or DM (#4864,
   * spec/behavior/chat/README.md § Forward).
   *
   * The forward is an ordinary text message in the destination, sent by the
   * caller through {@link ChatSendService.sendMessage}, so it dedupes on `client_message_id`,
   * resolves the comment's mentions, notifies and counts unread like any
   * post. Its `content` is the caller's comment, which may be empty, and its
   * `forwarded_from` is a copy of the original built here, never taken from
   * the client: the people in the destination may not be able to read the
   * source, so the copy is what they see.
   *
   * - The source must be readable by the caller (404 otherwise, as every
   *   message action answers), and the destination postable (404 / 403 from
   *   {@link ChatSendService.sendMessage}'s own check). The destination may be the source's
   *   channel.
   * - Only a live text message is forwarded: a card, a deleted message, or a
   *   forward of a deleted original with no comment is a 400.
   * - A forward of a forward never nests. With no comment of its own (no
   *   text, GIF or files), the source's copy is passed on, so the new
   *   forward still points at the original and follows its deletion.
   *   Otherwise the source itself is copied and its own copy dropped.
   * - Files are not copied: the copy counts them (`attachment_count`).
   *
   * Answers the new message masked for the caller, as a read would serve it,
   * with `deduplicated` set when a retry on the same `client_message_id`
   * answered the forward already made (so its analytics event isn't counted
   * twice, #4875).
   */
  async forwardMessage(input: {
    message_id: string;
    chapter_id: string;
    sender_id: string;
    channel_id: string;
    content?: string | null;
    client_message_id?: string | null;
    mention_picks?: readonly MentionPick[] | null;
  }): Promise<MaskedChatMessage & { deduplicated: boolean }> {
    const source = await this.channelAccess.assertMessageAccess(
      input.message_id,
      input.chapter_id,
      input.sender_id,
    );
    const copy = await this.forwardedCopyOf(source);
    const { message, deduplicated } = await this.chatSends.sendMessage({
      chapter_id: input.chapter_id,
      channel_id: input.channel_id,
      sender_id: input.sender_id,
      content: input.content ?? '',
      kind: 'text',
      client_message_id: input.client_message_id ?? null,
      mention_picks: input.mention_picks ?? null,
      forwarded_from: copy,
    });
    const masked = await this.chatMessageReads.maskOne(
      message,
      input.chapter_id,
      input.sender_id,
    );
    return { ...masked, deduplicated };
  }

  /** The copy a forward of `source` carries, or a 400 when it can't be forwarded. */
  private async forwardedCopyOf(
    source: ChatMessage,
  ): Promise<ChatForwardedMessage> {
    const refuse = () =>
      new InvalidInputError("This message can't be forwarded");
    if (source.is_deleted || (source.kind ?? 'text') !== 'text') {
      throw refuse();
    }
    const gif = storedGifOf(source.metadata?.gif);
    const attachmentCount = attachmentCountOf(source.metadata);
    const inner = source.forwarded_from ?? null;
    if (inner && !source.content.trim() && !gif && attachmentCount === 0) {
      // Nothing of its own to copy: pass the original's copy on.
      if (inner.deleted === true) throw refuse();
      return {
        message_id: inner.message_id,
        channel_id: inner.channel_id,
        sender_id: inner.sender_id ?? null,
        author_name: inner.author_name ?? null,
        content: inner.content ?? '',
        gif: inner.gif ?? null,
        attachment_count: inner.attachment_count ?? 0,
        created_at: inner.created_at,
      };
    }
    return {
      message_id: source.id,
      channel_id: source.channel_id,
      sender_id: source.sender_id,
      author_name: await this.authorNameOf(source),
      content: source.content,
      gif,
      attachment_count: attachmentCount,
      created_at: source.created_at,
    };
  }

  /**
   * The source's author as a reader would name them now: their display name,
   * or the row's own `author_name` for a message with no Frapp user. A failed
   * read leaves it null rather than failing the forward: a reader falls back
   * to the roster by `sender_id`, as it does for any message.
   */
  private async authorNameOf(source: ChatMessage): Promise<string | null> {
    if (!source.sender_id) return source.author_name ?? null;
    try {
      const [identity] = await this.users.findDisplayIdentitiesByIds([
        source.sender_id,
      ]);
      const name = identity?.display_name?.trim();
      return name ? name : (source.author_name ?? null);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-forward-author-name',
        message: `Could not read the author of message ${source.id}; the forward names no one`,
        error,
      });
      return source.author_name ?? null;
    }
  }
}

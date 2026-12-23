import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CHAT_LINK_PREVIEW_REPOSITORY,
  type IChatLinkPreviewRepository,
} from '#domain/repositories/chat-link-preview.repository.interface';
import {
  CHAT_MESSAGE_REPOSITORY,
  type IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { LINK_PREVIEW_BUCKET } from '#domain/constants/storage';
import { ChannelAccessService } from './channel-access.service';
import { ChatBlockService } from './chat-block.service';
import {
  isFromBlockedSender,
  maskBlockedMessages,
  type MaskedChatMessage,
} from './chat-block-mask';
import { objectKey, signForcedDownloads } from './signed-objects';
import { NotAllowedError, NotFoundError } from '#domain/errors/domain-error';

/** A preview image's signed URL lives an hour, as an attachment's does. */
const PREVIEW_IMAGE_URL_TTL_SECONDS = 3600;

/**
 * What a member does with a chat link preview card (#4806,
 * `spec/behavior/chat/README.md` § Link previews and embeds): the sender
 * removes it, and anyone who can read the channel gets the signed URL of its
 * image. The cards themselves are written by `LinkPreviewSweepService` and
 * ride on the message row.
 */
@Injectable()
export class ChatLinkPreviewService {
  private readonly logger = new Logger(ChatLinkPreviewService.name);

  constructor(
    @Inject(CHAT_LINK_PREVIEW_REPOSITORY)
    private readonly previews: IChatLinkPreviewRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storage: IStorageProvider,
    private readonly channelAccess: ChannelAccessService,
    private readonly chatBlocks: ChatBlockService,
  ) {}

  /**
   * The sender's "Remove preview": the card goes for everyone, the link stays
   * plain, and its image is deleted by the sweep. Only the sender, as only
   * the sender edits (Slack and Discord both let the poster remove an
   * unfurl). Idempotent: a message with no card answers as it is. Returns
   * the message as stored after, for the client's cache.
   */
  async remove(
    messageId: string,
    chapterId: string,
    userId: string,
  ): Promise<MaskedChatMessage> {
    const message = await this.channelAccess.assertMessageAccess(
      messageId,
      chapterId,
      userId,
    );
    if (message.sender_id !== userId) {
      throw new NotAllowedError(
        'Only the sender can remove a message’s preview',
      );
    }
    if (message.link_preview) {
      await this.previews.remove(chapterId, messageId);
    }
    const after = message.link_preview
      ? await this.messageRepo.findById(messageId)
      : message;
    if (!after) throw new NotFoundError('Message not found');
    // The row carries other members' words too (a thread's latest reply, a
    // forward's copy), so it is masked against the caller's own list, as
    // every message read is.
    const blocked = await this.chatBlocks.listBlockedUserIds(chapterId, userId);
    return maskBlockedMessages([after], blocked)[0];
  }

  /**
   * Signed URLs for the preview images of these messages in a channel, keyed
   * by message id, null where there is none to show: no image held, the
   * message deleted or in another channel, or sent by a member the caller
   * blocked (whose card the masked row already drops). Every requested id is
   * a key, so a client can tell "none" from "not asked".
   */
  async imageUrls(
    channelId: string,
    chapterId: string,
    userId: string,
    messageIds: readonly string[],
  ): Promise<Record<string, string | null>> {
    await this.channelAccess.assertChannelAccess(channelId, chapterId, userId);
    const ids = [...new Set(messageIds)];
    const result: Record<string, string | null> = Object.fromEntries(
      ids.map((id) => [id, null]),
    );
    if (ids.length === 0) return result;
    const [rows, blockedUserIds] = await Promise.all([
      this.previews.findImages(chapterId, channelId, ids),
      this.chatBlocks.listBlockedUserIds(chapterId, userId),
    ]);
    const blocked = new Set(blockedUserIds);
    const visible = rows.filter(
      (row) => !isFromBlockedSender(row.sender_id, blocked),
    );
    if (visible.length === 0) return result;
    const urls = await signForcedDownloads(
      this.storage,
      visible.map((row) => ({
        bucket: LINK_PREVIEW_BUCKET,
        storage_path: row.image_path,
      })),
      PREVIEW_IMAGE_URL_TTL_SECONDS,
      this.logger,
      { channelId, messages: ids.length },
      { many: 'link preview images', one: 'link preview image' },
    );
    for (const row of visible) {
      result[row.message_id] =
        urls.get(
          objectKey({
            bucket: LINK_PREVIEW_BUCKET,
            storage_path: row.image_path,
          }),
        ) ?? null;
    }
    return result;
  }
}

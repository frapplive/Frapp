import { Inject, Injectable } from '@nestjs/common';
import {
  CHAT_MESSAGE_ACTION_REPOSITORY,
  type IChatMessageActionRepository,
} from '#domain/repositories/chat.repository.interface';
import type {
  ChatChannelView,
  ChatMessageAction,
  ChatMessageAttachmentWithUrl,
} from '#domain/entities/chat.entity';
import type { ImportantMessages } from '#domain/entities';
import { CHANNEL_OPEN_PAGE_LIMIT } from '../../infrastructure/supabase/channel-open-early-read';
import { runWithEarlyReads } from '../../infrastructure/supabase/request-reads';
import type { ChannelMemberEntry } from './channel-access.service';
import { ChatAttachmentService } from './chat-attachment.service';
import {
  ChatBackgroundService,
  type ResolvedChatBackground,
} from './chat-background.service';
import type { MaskedChatMessage } from './chat-block-mask';
import { ChatBlockService } from './chat-block.service';
import { ChatImportantService } from './chat-important.service';
import { ChatLinkPreviewService } from './chat-link-preview.service';
import { ChatMentionService, toMentionRoleEntry } from './chat-mention.service';
import { ChatChannelListService } from './chat-channel-list.service';
import { ChatMessageReadService } from './chat-message-read.service';
import { ChannelAccessService } from './channel-access.service';
import { isReactionActionType } from '#domain/utils/message-action-types';

/** What `GET /v1/channels/:id/open` answers (#7465). */
export interface ChannelOpenView {
  channel: ChatChannelView;
  messages: MaskedChatMessage[];
  actions: ChatMessageAction[];
  /** Keyed by message id, for every message on the page that has files. */
  attachments: Record<string, ChatMessageAttachmentWithUrl[]>;
  /** Keyed by message id, for every message whose link card has an image. */
  link_preview_images: Record<string, string | null>;
  members: ChannelMemberEntry[];
  mention_roles: ReturnType<typeof toMentionRoleEntry>[];
  background: ResolvedChatBackground;
  important: ImportantMessages;
}

/**
 * Everything a channel screen reads when it opens, in one request (#7465).
 *
 * Before this, an open was about eight requests (`/:id`, `/:id/messages`,
 * `/:id/members`, `mention-roles?channel_id=`, the attachments and link
 * preview batches, the background), and each one repeated the session check,
 * `get_request_context`, the channel row, the block list and its own access
 * check, about 15 database calls apiece on a one-instance API.
 *
 * **The rules are the routes' own.** Each part is the very service method its
 * separate route calls, so who may see the channel, hidden and archived
 * channels, blocks and deleted messages are decided exactly as there, and a
 * caller who can't read the channel gets the same 403 or 404 before anything
 * else is read. What changes is only how often the shared rows are read: the
 * parts run in one read-only scope, so the channel row, the block list, the
 * roles and the roster are read once for all of them, and the guards ran
 * once.
 *
 * **The rows are usually here already.** `readChannelOpenEarly` fetches them
 * in one call beside the session check, and the scope starts from them
 * (`runWithEarlyReads`). A part it didn't bring (it failed, or the client
 * named no chapter) is read by its own repository, as on the separate route.
 *
 * Reactions and card actions are the one part with no route: clients read
 * `chat_message_actions` under their own session, where
 * `chat_message_actions_select` admits every row on a message the viewer can
 * read except a reaction from someone they blocked. The page's messages are
 * already proven readable, so the same rows are read here and the blocked
 * members' reactions left out ({@link visibleActions}).
 *
 * Not marked `@VerifySessionLocally`: it returns signed URLs to private
 * files, which that marker never covers.
 */
@Injectable()
export class ChatChannelOpenService {
  constructor(
    private readonly chatChannelLists: ChatChannelListService,
    private readonly chatMessageReads: ChatMessageReadService,
    private readonly channelAccess: ChannelAccessService,
    private readonly mentions: ChatMentionService,
    private readonly attachments: ChatAttachmentService,
    private readonly linkPreviews: ChatLinkPreviewService,
    private readonly backgrounds: ChatBackgroundService,
    private readonly chatBlocks: ChatBlockService,
    private readonly important: ChatImportantService,
    @Inject(CHAT_MESSAGE_ACTION_REPOSITORY)
    private readonly actionRepo: IChatMessageActionRepository,
  ) {}

  open(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChannelOpenView> {
    return runWithEarlyReads(async () => {
      // Stage 1 — first and alone: a caller who can't read the channel is
      // refused here, before any other part is read.
      const channel = await this.chatChannelLists.getChannel(
        channelId,
        chapterId,
        userId,
      );

      // Stage 2 — chain the message-dependent enrichment reads (actions,
      // attachments, link preview images) off `getMessages` alone and run that
      // chain beside the unrelated channel reads in one join.
      const [
        { messages, actions, attachments, linkPreviewImages },
        members,
        mentionRoles,
        background,
        blocked,
        important,
      ] = await Promise.all([
        this.readMessagesWithEnrichment(channelId, chapterId, userId),
        this.channelAccess.listChannelMembers(channelId, chapterId, userId),
        this.mentions.listMentionRoles(chapterId, userId, channelId, {
          useSharedRoster: true,
        }),
        this.backgrounds.getForChannel(channelId, chapterId, userId),
        this.chatBlocks.listBlockedUserIds(chapterId, userId),
        this.important.listUnseen(channelId, chapterId, userId),
      ]);

      return {
        channel,
        messages,
        actions: visibleActions(actions, blocked),
        attachments,
        link_preview_images: linkPreviewImages,
        members,
        mention_roles: mentionRoles.map(toMentionRoleEntry),
        background,
        important,
      };
    });
  }

  private async readMessagesWithEnrichment(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<{
    messages: MaskedChatMessage[];
    actions: ChatMessageAction[];
    attachments: Record<string, ChatMessageAttachmentWithUrl[]>;
    linkPreviewImages: Record<string, string | null>;
  }> {
    const messages = await this.chatMessageReads.getMessages(
      channelId,
      chapterId,
      userId,
      {
        limit: CHANNEL_OPEN_PAGE_LIMIT,
      },
    );
    const withFiles = messages
      .filter((message) => attachmentCount(message) > 0)
      .map((message) => message.id);
    const withImages = messages
      .filter(
        (message) => !message.is_deleted && message.link_preview?.has_image,
      )
      .map((message) => message.id);
    const [actions, attachments, linkPreviewImages] = await Promise.all([
      this.actionRepo.findEveryActionOnMessages(
        messages.map((message) => message.id),
      ),
      withFiles.length
        ? this.attachments.listAttachmentsForMessages(
            channelId,
            chapterId,
            userId,
            withFiles,
          )
        : {},
      withImages.length
        ? this.linkPreviews.imageUrls(channelId, chapterId, userId, withImages)
        : {},
    ]);
    return { messages, actions, attachments, linkPreviewImages };
  }
}

/** `metadata.attachment_count`, or 0 when it is absent or not a number. */
function attachmentCount(message: MaskedChatMessage): number {
  const count: unknown = message.metadata?.attachment_count;
  return typeof count === 'number' ? count : 0;
}

/**
 * The rows `chat_message_actions_select` hands the viewer, given rows on
 * messages they can read: all of them but a reaction (`reaction:…`) from a
 * member they blocked. Votes, sign-ups and other card answers stay, as the
 * policy keeps them.
 */
export function visibleActions(
  actions: readonly ChatMessageAction[],
  blockedUserIds: readonly string[],
): ChatMessageAction[] {
  if (blockedUserIds.length === 0) return [...actions];
  const blocked = new Set(blockedUserIds);
  return actions.filter(
    (action) =>
      !(
        isReactionActionType(action.action_type) && blocked.has(action.user_id)
      ),
  );
}

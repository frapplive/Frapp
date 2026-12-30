import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  isAskAnswerPostedBy,
  mentionPicksIn,
  readMentionPicks,
  readRolePicks,
  editedRolePicks,
  withoutObjectReplacement,
  type MentionPick,
  type MentionRolePick,
} from '@repo/validation';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import type {
  IChatChannelRepository,
  IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import type { ChatMessage, OpenedChannel } from '#domain/entities/chat.entity';
import {
  channelShows,
  chapterRunsChannel,
  messageBegan,
} from '#domain/utils/channel-access';
import {
  ChannelAccessService,
  type ReportedMessageGrant,
} from './channel-access.service';
import { sharedMessageReaders } from './between-chapters-notice';
import { ChatAttachmentService } from './chat-attachment.service';
import {
  DELETED_MESSAGE_CONTENT,
  redactDeletedMessage,
  tombstoneMetadata,
  tombstonePayload,
} from './chat-block-mask';
import { ChatMentionService } from './chat-mention.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { chatPushPreview } from './chat-push-preview';
import { NotificationService } from './notification.service';
import { LinkPreviewSweepService } from '../workers/link-preview-sweep.service';
import {
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';

/** What {@link ChatEditService.deleteReportedMessage} did, and where. */
export interface ReportedMessageRemoval {
  /** True when the message was already soft-deleted and nothing was written. */
  alreadyDeleted: boolean;
  /** The message's channel — an id only; it opens nothing. */
  channelId: string;
}

/** What {@link ChatEditService.reportedMessageState} knows about a reported message. */
export interface ReportedMessageState {
  channelId: string;
  isDeleted: boolean;
}

/**
 * `metadata` with its `mention_picks` (#3835) and `role_picks` (#7612)
 * replaced by `picks` and `rolePicks`, each dropped when none.
 */
function withPicks(
  metadata: Record<string, any> | null | undefined,
  picks: readonly MentionPick[],
  rolePicks: readonly MentionRolePick[],
): Record<string, any> {
  const next: Record<string, any> = { ...(metadata ?? {}) };
  delete next.mention_picks;
  delete next.role_picks;
  if (picks.length > 0) next.mention_picks = picks;
  if (rolePicks.length > 0) next.role_picks = rolePicks;
  return next;
}

/**
 * The text's `scheme://…` tokens, in order, as one string: an edit whose
 * tokens are unchanged can't have changed the link the preview trigger
 * queues, so it needs no wake. Looser than the trigger's own match, never
 * stricter, so a changed link always wakes.
 */
function linksIn(text: string | null | undefined): string {
  return (text ?? '').match(/[a-z][a-z0-9+.-]*:\/\/\S+/gi)?.join(' ') ?? '';
}

/** What happens to a message after it is sent: an edit, a delete, a removal from a report. */
@Injectable()
export class ChatEditService {
  private readonly logger = new Logger(ChatEditService.name);

  constructor(
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    private readonly channelAccess: ChannelAccessService,
    // Every read and write of the chat buckets goes through it (#1380).
    private readonly attachments: ChatAttachmentService,
    // `@`-mention resolution, members and roles (2026-11-06).
    private readonly mentions: ChatMentionService,
    // An edit rewrites the preview its notifications carry.
    private readonly notifications: NotificationService,
    // An edited link's preview is read now, not at the next tick
    // (#6061 step 5).
    private readonly linkPreviews: LinkPreviewSweepService,
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
  ) {}

  async editMessage(
    messageId: string,
    chapterId: string,
    senderId: string,
    content: string,
    picked: readonly MentionPick[] = [],
  ): Promise<ChatMessage> {
    // Ownership alone is not enough: a member removed from another chapter
    // would still pass the sender check on their historical messages there.
    // Authorized as a "post" — an edit writes new member-authored content into
    // the channel, so it must clear the same gates as sending. Otherwise a
    // member left off a channel's who-can-post list could rewrite an older
    // message of theirs to arbitrary text and broadcast it.
    //
    // A thread reply re-authorizes as `thread`, the operation it was written
    // under (#3785): a member may reply in a thread under an announcement, so
    // `post`'s read-only gate would let them write a reply they can never
    // fix. Read first to learn which; the archive and audit-log rules
    // apply to both.
    const { message: seen } = await this.channelAccess.messageAndChannel(
      messageId,
      chapterId,
      senderId,
      'read',
      { between: true },
    );
    const { message, channel } = await this.channelAccess.messageAndChannel(
      messageId,
      chapterId,
      senderId,
      seen.thread_root_id ? 'thread' : 'post',
      { between: true },
    );

    if (message.sender_id !== senderId) {
      throw new NotAllowedError('You can only edit your own messages');
    }

    // An imported Discord message is a record of what was said then. Its
    // sender can be a member (they linked their Discord account, #2878), who
    // may delete it like any message of theirs but not rewrite it. The clients
    // already hide Edit on imported rows (`canEditMessage` in
    // `@repo/chat-core`); this is the rule, since a client is not a control.
    // After the ownership check, so a non-owner learns nothing about the row.
    if (message.kind === 'imported') {
      throw new NotAllowedError('Imported messages cannot be edited');
    }

    if (message.is_deleted) {
      throw new InvalidInputError('Cannot edit a deleted message');
    }

    // A card's body is its payload, and its `content` is the line a push,
    // the channel preview and search read for it (a form's or sign-up's
    // title, a poll's question, a minutes card's line): not the member's
    // words to edit. The clients offer Edit on a text message only
    // (`canEditMessage` in `@repo/chat-core`); this is the rule, so an edit
    // can't make that line disagree with the card.
    if ((message.kind ?? 'text') !== 'text') {
      throw new InvalidInputError('A card cannot be edited');
    }

    // A GIF message is the GIF, with no text to change (#4631); the clients
    // hide Edit on it (`canEditMessage`), and this is the rule.
    if (message.metadata && 'gif' in message.metadata) {
      throw new InvalidInputError('A GIF cannot be edited');
    }

    // Cleaned as a send is (#4346). An edit has no attachments to stand in for
    // text, so one that is blank once cleaned is refused here, in words a
    // member can act on, as a blank send is.
    content = withoutObjectReplacement(content);
    if (!content.trim()) {
      throw new InvalidInputError('An edited message needs some text');
    }

    // Re-resolve mentions against the new body. Skipping this leaves the stored
    // list describing text that no longer exists: editing `@jane` in never
    // counts toward her badge, and editing her out leaves a mention of a
    // message that no longer names her. `spec/behavior/chat/README.md` defines
    // mention count as a subset of the unread set, which is only true if the
    // two are recomputed together.
    //
    // No push fires on an edit, so adding a mention here highlights and counts
    // but does not notify — the alternative, re-running the push tier on every
    // edit, would make an edit a way to notify someone repeatedly.
    //
    // A reply's ping of the author it quotes (#3844) is not re-resolved: the
    // edit keeps it exactly as the send stored it, since the reply still
    // quotes them (`ChatMentionService.resolveForEdit`).
    //
    // The picks the message was sent with are kept (#3835): a client sends
    // only the ones made in this edit, and an old client none, so without the
    // stored ones an edit would read a picked `@Jane Doe` whose member has
    // since left as `@Jane`, and hand it to whoever is the only Jane now.
    const storedPicks = readMentionPicks(message.metadata?.mention_picks);
    const mentionPicks = mentionPicksIn(content, [...picked, ...storedPicks]);
    const storedRolePicks = readRolePicks(message.metadata?.role_picks);
    const previousMentions = message.mentions ?? [];
    const quotedAuthorId = await this.quotedAuthorId(
      message.reply_to_id ?? null,
    );
    const edit = channel.seat
      ? await this.mentions.resolveForSharedEdit(
          channel,
          content,
          previousMentions,
          quotedAuthorId,
          mentionPicks,
          () => this.beganAt(message),
        )
      : await this.mentions.resolveForEdit(
          chapterId,
          senderId,
          // Who can read it now, which the new body's mentions are narrowed
          // to (#6783).
          channel,
          content,
          previousMentions,
          quotedAuthorId,
          message.content ?? '',
          { previous: storedPicks, next: mentionPicks },
        );
    const { mentions } = edit;
    // A stored role pick the new body still writes is kept when the new
    // resolve gave its label none (#7612): the role was renamed since, or a
    // read failed, and the id is what still names it.
    const rolePicks = editedRolePicks(content, edit.rolePicks, storedRolePicks);

    const edited = await this.messageRepo.update(messageId, {
      content,
      mentions,
      // Written only when there are picks to keep or to drop, so an ordinary
      // edit leaves the row's metadata as it was.
      // The same for role picks (#7612): an old message gains them only when
      // its edited body names a role, tier or group.
      ...(storedPicks.length > 0 ||
      mentionPicks.length > 0 ||
      storedRolePicks.length > 0 ||
      rolePicks.length > 0
        ? { metadata: withPicks(message.metadata, mentionPicks, rolePicks) }
        : {}),
      edited_at: new Date().toISOString(),
    });
    // An edit that changed a link has queued it again; one that kept them
    // queued nothing, so it costs no read. Nothing between chapters is queued.
    if (!channel.seat && linksIn(edited.content) !== linksIn(message.content)) {
      this.linkPreviews.wake(edited.content);
    }
    await this.rewriteNotificationsForEdit(edited, channel, senderId);
    return edited;
  }

  /**
   * Who wrote the message a reply quotes, for an edit to keep the reply's
   * ping (`ChatMentionService.resolveForEdit`). `null` when it quotes
   * nothing, and `undefined` when the read fails: an edit must not fail, or
   * drop a ping it cannot check, for a lookup that only decides the ping.
   */
  private async quotedAuthorId(
    replyToId: string | null,
  ): Promise<string | null | undefined> {
    if (!replyToId) return null;
    try {
      const quoted = await this.messageRepo.findById(replyToId);
      return quoted?.sender_id ?? null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-edit-quoted-author',
        message: `Failed to read the message ${replyToId} a reply quotes; the edit keeps its stored mentions`,
        error,
      });
      return undefined;
    }
  }

  /**
   * The in-app rows this message produced quote its old text (#4418). Only
   * members who can still read the channel get the new text: a row its owner
   * kept after losing access holds only what they were sent while they had
   * it, and an edit must not hand them more. Best-effort, like the rewrite
   * itself: the edit has landed, so a failed reader lookup is reported and
   * leaves the old text.
   *
   * A notification is filed under the chapter its owner reads the channel for,
   * so between chapters each chapter's readers are rewritten apart.
   */
  private async rewriteNotificationsForEdit(
    edited: ChatMessage,
    channel: OpenedChannel,
    editorId: string,
  ): Promise<void> {
    const readerIds = new Map<string, string[]>();
    try {
      if (channel.seat) {
        const readers = await sharedMessageReaders(
          this.shared,
          this.messageRepo,
          edited,
        );
        for (const reader of readers) {
          const ids = readerIds.get(reader.chapter_id) ?? [];
          ids.push(reader.user_id);
          readerIds.set(reader.chapter_id, ids);
        }
      } else {
        const readers = await this.channelAccess.listChannelMembers(
          edited.channel_id,
          channel.chapter_id,
          editorId,
        );
        readerIds.set(
          channel.chapter_id,
          readers.map((r) => r.user_id),
        );
      }
    } catch (err) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-edit-notification-readers',
        message: `Could not resolve the readers of channel ${edited.channel_id} to rewrite the notifications for edited message ${edited.id}`,
        error: err,
      });
      return;
    }
    await Promise.all(
      Array.from(readerIds, ([chapterId, ids]) =>
        this.notifications.rewriteChatMessagePreview(
          chapterId,
          edited.id,
          chatPushPreview(edited),
          ids,
        ),
      ),
    );
  }

  private async beganAt(message: ChatMessage): Promise<string> {
    const root = message.thread_root_id
      ? await this.messageRepo.findById(message.thread_root_id)
      : null;
    return messageBegan(message, root);
  }

  /**
   * Which of `messageIds` were deleted, among the messages the caller reads in
   * this chapter (#5154). The phone asks on foreground about the chat pushes
   * still in its tray, so a message deleted while it was closed leaves the
   * tray without the member opening that conversation
   * (`spec/behavior/chat/README.md` § Edit and delete).
   *
   * Answers only for channels the caller reads now, archived ones included
   * (an archived group DM stays readable, so its pushes are theirs): an id in
   * a channel they can't read, in another chapter, still live, or unknown is
   * simply not returned, so the answer says nothing about messages they
   * couldn't open. A push from a conversation between chapters is in the tray
   * too, so those are asked about by the caller's place in each.
   */
  async findDeletedMessageIds(
    chapterId: string,
    userId: string,
    messageIds: string[],
  ): Promise<string[]> {
    const deleted = await this.messageRepo.findDeletedAmong([
      ...new Set(messageIds),
    ]);
    if (deleted.length === 0) return [];
    const readable = await this.channelAccess.filterAccessibleChannelIds(
      chapterId,
      userId,
      deleted.map((row) => row.channel_id),
      { includeArchived: true },
    );
    const elsewhere = deleted.filter((row) => !readable.has(row.channel_id));
    const shared = await this.inViewBetweenChapters(
      chapterId,
      userId,
      elsewhere,
    );
    return deleted
      .filter((row) => readable.has(row.channel_id) || shared.has(row.id))
      .map((row) => row.id);
  }

  private async inViewBetweenChapters(
    chapterId: string,
    userId: string,
    rows: readonly { id: string; channel_id: string }[],
  ): Promise<Set<string>> {
    if (rows.length === 0) return new Set();
    const seats = await this.shared.findSeats(userId, chapterId, [
      ...new Set(rows.map((row) => row.channel_id)),
    ]);
    if (seats.length === 0) return new Set();
    const channels = new Map(seats.map(({ channel }) => [channel.id, channel]));
    const began = await this.messageRepo.findBegan(rows.map((row) => row.id));
    return new Set(
      rows
        .filter((row) => {
          const channel = channels.get(row.channel_id);
          const at = began.get(row.id);
          return channel && at !== undefined && channelShows(channel, at);
        })
        .map((row) => row.id),
    );
  }

  async deleteMessage(
    messageId: string,
    chapterId: string,
    requesterId: string,
    hasManagePermission: boolean,
  ): Promise<ChatMessage> {
    // A `delete`: read access, and never one of Frapp's entries in the audit
    // log, which nobody removes, `channels:manage` and the President included
    // (#3909). A member's own post there, from before it was read-only, can
    // still go.
    const { message, channel } = await this.channelAccess.messageAndChannel(
      messageId,
      chapterId,
      requesterId,
      'delete',
      { between: true },
    );

    if (
      message.sender_id !== requesterId &&
      !(hasManagePermission && chapterRunsChannel(channel)) &&
      !isAskAnswerPostedBy(message, requesterId)
    ) {
      throw new NotAllowedError(
        'You can only delete your own messages unless you have channels:manage permission',
      );
    }

    // The files are the channel's, so they go by whoever owns it.
    return this.softDeleteMessage(message, channel.chapter_id);
  }

  /**
   * Remove the one message an open report names (#2311, option 1).
   *
   * **Not a second delete path.** Authorization goes through the same
   * `assertMessageAccess` every message action uses, with the report as an
   * explicit capability ({@link ReportedMessageGrant}) rather than a forked
   * predicate; the write is the same {@link softDeleteMessage} `deleteMessage`
   * ends in, so the tombstone, the `metadata` wipe and the attachment purge
   * cannot drift between an author deleting their own message and an officer
   * removing a reported one.
   *
   * The officer's `channels:manage` is proven by the route
   * (`POST /v1/chat/reports/:id/remove-message`), in the same chapter the grant
   * was read in. What this adds on top:
   *
   * - **No sender check.** The report, not authorship, is the authority.
   * - **A message already soft-deleted is not an error**, and nothing is
   *   written: `{ alreadyDeleted: true }`. The content is gone whoever removed
   *   it — its sender, an officer's ordinary delete, a sibling report's
   *   removal, or an earlier attempt of this same call that failed after the
   *   delete landed — and the report still has to close. Refusing would strand
   *   it open with nothing left to act on, and a retry of a half-finished
   *   removal would never succeed. The caller learns which happened, so it can
   *   say so honestly rather than claim a removal it did not make.
   *
   * `chapterId` is the caller's active chapter, or for Frapp's team whoever
   * owns the channel (null for a `SHARED_DM`), taken separately from the
   * grant's own so the predicate compares two independently sourced values
   * rather than one against itself.
   *
   * Returns no part of the row but its `channel_id`: the caller must not
   * receive the message. The only thing the officer is entitled to from a DM
   * is the snapshot the report already holds. The channel id is an id, not a
   * read — every channel route still refuses it — and it is what lets the
   * client blank that one timeline's cached copy rather than refetch them all
   * (`ChatReportRemovalDto.channel_id`).
   */
  async deleteReportedMessage(
    grant: ReportedMessageGrant,
    chapterId: string | null,
    officerUserId: string,
  ): Promise<ReportedMessageRemoval> {
    // A `delete` through the grant: the report stands in for channel access,
    // and the audit log still keeps Frapp's entries (#3909).
    const message = await this.channelAccess.assertMessageAccess(
      grant.messageId,
      chapterId,
      officerUserId,
      'delete',
      grant,
    );

    if (message.is_deleted) {
      return { alreadyDeleted: true, channelId: message.channel_id };
    }

    await this.softDeleteMessage(message, chapterId);
    return { alreadyDeleted: false, channelId: message.channel_id };
  }

  /**
   * Whether a reported message is still there, and which channel it is in —
   * or `null` when there is no such message in this chapter (hard-deleted by a
   * channel delete or the import purge).
   *
   * **A state read, not an authorization.** It returns no content and grants
   * nothing, and it has exactly three callers in `ChatReportService`, each
   * passing a message id it already holds by right: a message the reporter
   * was just authorized to read (the re-check after a report is written); the
   * message a chapter-scoped, reviewer-visible report names, for the removal
   * route's answer to a report that is already `actioned`; and the same
   * message after a removal of it failed on a 5xx or a lost response
   * (`messageStateAfterFailedRemoval`), from a report that call had just
   * claimed. The channel must still resolve inside `chapterId`, as every
   * message path here requires. For a report to Frapp that is the council, or
   * null for two people at different chapters, and `findById` leaves out both.
   */
  async reportedMessageState(
    messageId: string,
    chapterId: string | null,
  ): Promise<ReportedMessageState | null> {
    const message = await this.messageRepo.findById(messageId);
    if (!message) return null;
    const own =
      chapterId === null
        ? null
        : await this.channelRepo.findById(message.channel_id, chapterId);
    const channel =
      own ?? (await this.channelRepo.findSharedById(message.channel_id));
    if (channel?.chapter_id !== chapterId) return null;
    return { channelId: message.channel_id, isDeleted: message.is_deleted };
  }

  /**
   * The soft delete itself — shared by {@link deleteMessage} and
   * {@link deleteReportedMessage}, which differ only in who may call them.
   * Callers authorize first; this does not.
   */
  private async softDeleteMessage(
    message: Pick<ChatMessage, 'id' | 'kind' | 'metadata' | 'payload'>,
    owner: string | null,
  ): Promise<ChatMessage> {
    const messageId = message.id;
    const deleted = await this.messageRepo.update(messageId, {
      content: DELETED_MESSAGE_CONTENT,
      is_deleted: true,
      metadata: tombstoneMetadata(message),
      // A card's data lives here (an event's name and place, a poll's
      // question and options, a task's fields), so a delete that left it
      // would remove only the words around it (#1575). Cleared, not kept for
      // an undelete: there is none, and an officer's removal of a reported
      // card has to remove what was reported. `maskBlockedMessages` strips it
      // on read too, for rows deleted before this cleared it. An imported
      // row keeps only its Discord handle (`tombstonePayload`).
      payload: tombstonePayload(message),
      // A flag labels content that is now gone (#3921), and a deleted
      // message must not keep raising the Important strip.
      flag: null,
      flagged_by: null,
      flagged_at: null,
      // A deleted forward keeps nothing of the copy it carried (#4864).
      forwarded_from: null,
    });
    // The in-app notifications that quote the message go in the same
    // statement: `chat_messages_forget_notifications` deletes every row whose
    // `chat_message_id` is this message as `is_deleted` turns true (#4418).

    // Purge after the flag lands, not before. Soft delete leaves the attachment
    // rows in place (they cascade only with the message itself), so nothing is
    // lost by reading them afterwards — the ordering is chosen for the failure
    // modes, not for access. `listMessageAttachments` 404s an `is_deleted`
    // message, so once this update commits the API mints no *new* download
    // URLs. Purging first and then failing the update would leave a visible
    // message with dead downloads; this way a failed purge leaves an orphan,
    // which is the state we are in today anyway.
    //
    // Everything after this point is best-effort — the row is the source of
    // truth, and a Storage or PostgREST fault must not roll back a delete the
    // member asked for, or turn it into a 500.
    await this.attachments.purgeRemovedMessageAttachments(messageId, owner);

    return redactDeletedMessage(deleted);
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  isAnnouncementChannel,
  isModuleEnabled,
  mentionPicksIn,
  withoutObjectReplacement,
} from '@repo/validation';
import {
  channelAllowsThreads,
  channelShows,
} from '#domain/utils/channel-access';
import { normalizeSignupCard } from '#domain/utils/signup-card-rules';
import { normalizeFindTimeCard } from '#domain/utils/find-time-card-rules';
import { normalizeFormCard } from '#domain/utils/form-card-rules';
import { normalizeRolePickerCard } from '#domain/utils/role-picker-card-rules';
import { normalizePollCard } from '#domain/utils/poll-card-rules';
import { jsonLength } from '#domain/utils/json-length';
import {
  CHAT_CARD_PAYLOAD_MAX_CHARS,
  CHAT_FORM_CARD_PAYLOAD_MAX_CHARS,
} from '#domain/constants/chat';
import {
  CHAT_THREAD_REPOSITORY,
  type IChatThreadRepository,
} from '#domain/repositories/chat-thread.repository.interface';
import {
  CHAT_MESSAGE_REPOSITORY,
  ChatFirstTextError,
  ChatMessageDuplicateError,
} from '#domain/repositories/chat.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { runWithEarlyReads } from '../../infrastructure/supabase/request-reads';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type {
  ChatMessage,
  ChatMessageKind,
  OpenedChannel,
} from '#domain/entities/chat.entity';
import { ChannelAccessService } from './channel-access.service';
import { assertModuleEnabled } from './module-gate';
import {
  ChatAttachmentService,
  attachmentMetadataOf,
} from './chat-attachment.service';
import { redactDeletedMessage } from './chat-block-mask';
import { ActivationService } from './activation.service';
import { AnalyticsService } from './analytics.service';
import { ChatMentionService } from './chat-mention.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { LinkPreviewSweepService } from '../workers/link-preview-sweep.service';
import { type SendMessageInput } from './chat-inputs';
import { firstTextRefusal } from './first-text-refusal';
import {
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';

/**
 * Kinds that assert a server-side side effect (a ledger write, a created task,
 * event, service entry, or rush candidate, an audit row). A client must never
 * post these directly — only a trusted server caller may, via
 * `SendMessageInput.system_originated`. `loading` stays client-postable: it is
 * the optimistic placeholder for the heavy-command pattern.
 */
const SERVER_ONLY_KINDS: ReadonlySet<ChatMessageKind> = new Set([
  'event',
  'points',
  'task',
  'hours',
  'rush',
  'system_audit',
  // `imported` asserts "this is archived history from another system". It is
  // written only by the archive importer on the service-role path, and it is
  // load-bearing in three places a client must not be able to reach: it is
  // excluded from unread counts, it is excluded from the Realtime carrier
  // policy, and it short-circuits the push worker. A client that could post one
  // would have a message that never notifies and never appears live.
  'imported',
  // A Frapp Intelligence answer posted to the channel (#4713). Written only by
  // `AskPostService`, from an answer the server itself sealed, under the
  // Frapp sender. A client that could post one would be writing in Frapp's
  // name with sources it made up.
  'ask_answer',
  // Posted minutes sent to a channel (#7285). Written only by
  // `sendMinutesCard`, from minutes `MeetingService.channelCardFor` read under
  // their own rule, so nobody can put another name or day on a meeting.
  'minutes',
  // A prospect's yes to a bid, on old messages (#6561). Nothing writes it.
  'bid_accepted',
  // The day's sign-ups in the recruitment card channel (#5985). Written only
  // by `RushSignupsCardService`, on the service-role path.
  'rush_signups',
]);

/**
 * What a conversation between chapters takes. Every other card belongs to one
 * chapter, and there it would open nothing for the rest.
 */
const BETWEEN_CHAPTERS_KINDS: ReadonlySet<ChatMessageKind> = new Set([
  'text',
  'poll',
]);

/**
 * Client-postable kinds that are a toggleable module's artifact, keyed to that
 * module. `sendMessage` refuses one while its module is off, with the same
 * refusal `ChapterGuard` returns for the module's own routes (#2993): the chat
 * send route is an always-on module's, so route metadata can't gate it.
 *
 * The server-only kinds need no entry: their only writers are the modules' own
 * services, reached through controllers that carry `@RequireModule`. `dues` is
 * here so nobody can post a dues card while dues is taken out (#8258).
 */
const MODULE_GATED_KINDS: Readonly<Partial<Record<ChatMessageKind, string>>> = {
  poll: 'polls',
  dues: 'dues',
  // Find a time (#6335) ends in an event, so it is the Events module's.
  find_time: 'events',
};

/**
 * The card payload a client's send stores. A poll card is checked and rebuilt
 * from its known fields (`normalizePollCard`), which drops the early close
 * only `PollService.close` writes (`closed_at` / `closed_by`, #3794), so a
 * card can't arrive already closed, or "closed by" someone else. A sign-up or
 * form card (#3926) is checked and rebuilt too, because `claim_signup_slots`
 * trusts its slots' ids and limits on every claim; a card that can't be read
 * is refused with a 400 rather than stored as a card nobody can sign up on.
 *
 * Then a client's card is held to a length as JSON, since every reader of
 * the channel downloads it and the kinds stored as sent (an announcement, a
 * dues card) had no bound but the body limit: a form to
 * {@link CHAT_FORM_CARD_PAYLOAD_MAX_CHARS}, every other kind to
 * {@link CHAT_CARD_PAYLOAD_MAX_CHARS}.
 */
function cardPayloadForSend(
  kind: ChatMessageKind,
  payload: Record<string, any> | null | undefined,
  fromClient: boolean,
): Record<string, any> | null {
  const card = checkedCardPayload(kind, payload);
  if (!fromClient) return card;
  if (kind === 'form') {
    if (jsonLength(card) > CHAT_FORM_CARD_PAYLOAD_MAX_CHARS) {
      throw new InvalidInputError(
        'This form is too long to post. Shorten some questions or options and try again.',
      );
    }
  } else if (jsonLength(card) > CHAT_CARD_PAYLOAD_MAX_CHARS) {
    throw new InvalidInputError(
      'This card is too long to post. Shorten it and try again.',
    );
  }
  return card;
}

function checkedCardPayload(
  kind: ChatMessageKind,
  payload: Record<string, any> | null | undefined,
): Record<string, any> | null {
  if (kind === 'poll') {
    const checked = normalizePollCard(payload);
    if ('error' in checked) throw new InvalidInputError(checked.error);
    return { ...checked.card };
  }
  if (kind === 'signup') {
    const checked = normalizeSignupCard(payload);
    if ('error' in checked) throw new InvalidInputError(checked.error);
    return { ...checked.card };
  }
  // A form card (#3926 step 3) the same way: the answer route checks every
  // answer against its questions.
  if (kind === 'form') {
    const checked = normalizeFormCard(payload);
    if ('error' in checked) throw new InvalidInputError(checked.error);
    return { ...checked.card };
  }
  // Find a time (#6335) likewise: the answer route trusts its option ids and
  // the Schedule route its times.
  if (kind === 'find_time') {
    const checked = normalizeFindTimeCard(payload);
    if ('error' in checked) throw new InvalidInputError(checked.error);
    return { ...checked.card };
  }
  // A role picker (#4958) keeps only its title and role ids. The caller has
  // checked who may post one and that each role is marked
  // (`ChatController.sendMessage`).
  if (kind === 'role_picker') {
    const checked = normalizeRolePickerCard(payload);
    if ('error' in checked) throw new InvalidInputError(checked.error);
    return { ...checked.card };
  }
  return payload ?? null;
}

/**
 * An announcement card is drawn with the chapter's official chrome (the
 * megaphone and the "Announcement" label), so only the place that makes a
 * message an announcement may carry one: a timeline post in the announcements
 * channel (`isAnnouncementChannel`), whose who-can-post list `assertChannelAccess`
 * has already checked (#3722). That is the predicate the push worker decides
 * an announcement push by, so the card and the push can't disagree. Anywhere
 * else (`#general`, a DM, a thread under an announcement) the send is refused
 * rather than stored as plain text: `/announce` only ever posts to that
 * channel, so a refusal here is a hand-built request, and quietly changing
 * its kind would hide that from the sender (#3414).
 */
function misplacedAnnouncement(
  kind: ChatMessageKind,
  channel: Pick<OpenedChannel, 'name' | 'type' | 'is_read_only'>,
  threadRootId: string | null,
): boolean {
  if (kind !== 'announcement') return false;
  return threadRootId !== null || !isAnnouncementChannel(channel);
}

/** `metadata.attachment_count` when it is a whole positive number, else 0. */
export function attachmentCountOf(
  metadata: Record<string, unknown> | null | undefined,
): number {
  const raw = metadata?.attachment_count;
  return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? raw : 0;
}

/**
 * A send's own `metadata`, without the keys only the server stamps.
 * `attachment_count`, `attachment_photos` and `attachment_videos` describe the
 * attachment rows, so they come from `attachmentMetadataOf`, never the client:
 * a forged count drew a placeholder per claimed file on every reader (#3879
 * review).
 */
function clientMetadata(
  metadata: Record<string, any> | undefined,
): Record<string, any> {
  const own = { ...(metadata ?? {}) };
  delete own.attachment_count;
  delete own.attachment_photos;
  delete own.attachment_videos;
  // The server's own too (#4631): a GIF's URL is checked against the
  // provider's media host on the way in, so a client can't write one here.
  delete own.gif;
  // And the picks (#3835), which arrive as `mention_picks` and are kept only
  // where the body still writes them: a client's own copy here would pin a
  // token to a member the send never checked.
  delete own.mention_picks;
  // Role picks (#7612) are the server's resolve, never a client's word.
  delete own.role_picks;
  return own;
}

export interface SentChatMessage {
  message: ChatMessage;
  /** It had already been sent: a retry on the same `client_message_id`. */
  deduplicated: boolean;
  /** Sent to one person at another chapter. */
  direct?: true;
}

/**
 * The one way a message a member or Frapp sends reaches a channel: the checks
 * on who, where and what, then the row, its files and its thread, in an order
 * that matters.
 */
@Injectable()
export class ChatSendService {
  private readonly logger = new Logger(ChatSendService.name);

  constructor(
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly activation: ActivationService,
    // Attachments, avatars and the purge (#1380): every read and write of the
    // chat buckets goes through it. `sendMessage` keeps the ordering.
    private readonly attachments: ChatAttachmentService,
    // `@`-mention resolution, members and roles (2026-11-06).
    private readonly mentions: ChatMentionService,
    // Message threads (#3785): a thread reply's auto-follow and read cursor.
    @Inject(CHAT_THREAD_REPOSITORY)
    private readonly threads: IChatThreadRepository,
    // A sent link's preview is read now, not at the next tick
    // (#6061 step 5).
    private readonly linkPreviews: LinkPreviewSweepService,
    private readonly analytics: AnalyticsService,
    // Writing to someone at another chapter who asked you accepts it.
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
  ) {}

  /**
   * Hot-path send. Mirrors the retired `chat-send` Edge Function:
   *
   * - Authorizes via the shared `canAccessChannel` predicate with
   *   `operation: "post"` so a channel's who-can-post list decides
   *   (#announcements), and the audit log (`is_audit_log`, #chapter-audit)
   *   refuses every member, the President included (#3909). A quote reply is
   *   a post, so the same gate decides it (#3722).
   * - Cross-channel reply links are rejected before the insert.
   * - Idempotent on `client_message_id`: a retried POST with the same
   *   `(channel_id, sender_id, client_message_id)` triple returns the
   *   existing row with `deduplicated: true` instead of inserting again
   *   (partial unique index `idx_chat_messages_dedupe`).
   * - Emits no Realtime broadcast. Delivery is the Postgres Changes
   *   subscription on `chat_messages` (`spec/ui/resilience/message-delivery.md#receiving-messages-realtime`), which
   *   clients hold on `chat:channel:<id>`. A `new_message` broadcast used to
   *   be emitted here on a bespoke `chapter:<id>` topic, left over from the
   *   retired `chat-send` Edge Function; no client ever subscribed to it, so
   *   it was removed in #472 (2026-09-02) rather than instrumented. The topic
   *   stays `chat:channel:<id>` because the push worker reads who is in the
   *   channel there. The database, not this service, broadcasts that a message
   *   exists, to each reader's `inbox:<user id>` (#5754). Pinned by
   *   `chat-realtime-carrier.spec.ts`.
   */
  async sendMessage(sent: SendMessageInput): Promise<SentChatMessage> {
    // The text loses U+FFFC, the placeholder a phone keyboard leaves where a
    // picture or sticker couldn't go, before anything reads it: the emptiness
    // rule, the mentions and the insert all see the cleaned text (#4346).
    // Here rather than in the DTO, so the server's own cards built from a
    // member's typing (a task title, an event name) are cleaned too.
    const input = { ...sent, content: withoutObjectReplacement(sent.content) };
    // A message that is nothing but a file is a real message.
    const hasFiles = (input.attachments ?? []).length > 0;

    const gif = input.gif ?? null;
    if (gif) {
      // Words typed with a GIF are its caption (#8187): the GIF stays in
      // `metadata.gif` and the words are the message's text. Files never go
      // with one.
      if (hasFiles) {
        throw new InvalidInputError('A GIF message has no attachments');
      }
      if ((input.kind ?? 'text') !== 'text') {
        throw new InvalidInputError('Only a plain message can be a GIF');
      }
    } else if (!input.content.trim() && !hasFiles && !input.forwarded_from) {
      throw new InvalidInputError(
        'A message needs content or at least one attachment',
      );
    }

    if (
      input.kind &&
      SERVER_ONLY_KINDS.has(input.kind) &&
      input.system_originated !== true
    ) {
      throw new NotAllowedError(
        `Messages of kind "${input.kind}" are server-originated and cannot be posted directly`,
      );
    }

    const threadRootId = input.thread_root_id ?? null;
    const channel = await runWithEarlyReads(() =>
      this.channelAccess.assertChannelAccess(
        input.channel_id,
        input.chapter_id,
        input.sender_id,
        // A thread reply authorizes as `thread`, which a read-only channel
        // allows: any reader may thread under an announcement (#3785).
        threadRootId ? 'thread' : 'post',
        { between: input.between },
      ),
    );
    const kind: ChatMessageKind = input.kind ?? 'text';
    // The database refuses it too. Said here so it costs nothing first: a file
    // would be read back and cleaned before the insert.
    if (
      channel.seat &&
      channel.seat.texts_left !== null &&
      (hasFiles || gif || kind !== 'text')
    ) {
      throw firstTextRefusal(this.analytics, input.chapter_id, 'text_only');
    }
    let attachments = this.attachments.validateAttachmentInputs(
      input.attachments ?? [],
      channel,
    );

    if (channel.seat && !BETWEEN_CHAPTERS_KINDS.has(kind)) {
      throw new InvalidInputError('Only a message or a poll can be sent here');
    }

    const { threadRoot, replyTo } = await this.assertSendTargets(channel, {
      reply_to_id: input.reply_to_id ?? null,
      thread_root_id: threadRootId,
    });

    // A refusal below that only exists because something changed after the
    // card committed (the module switched off, the announcements channel
    // renamed or opened up) must not refuse that card's replay: answer it as
    // the duplicate below would, or the client's outbox marks a card that
    // exists on the server as failed. Nothing is written on this path, not
    // even the attachment repair.
    const committedReplay = async () => {
      const existing = input.client_message_id
        ? await this.messageRepo.findByClientMessageId(
            input.channel_id,
            input.sender_id,
            input.client_message_id,
          )
        : null;
      return existing && existing.kind === kind
        ? { message: redactDeletedMessage(existing), deduplicated: true }
        : null;
    };

    if (misplacedAnnouncement(kind, channel, threadRootId)) {
      const replay = await committedReplay();
      if (replay) return replay;
      throw new NotAllowedError(
        'Announcements can only be posted in the announcements channel',
      );
    }
    // Before anything is written (thread follows, the attachment repair), so
    // a card that can't be stored costs nothing. A card these checks refuse
    // may still be one that committed before they were this strict (a poll
    // checked since 2026-11-17, every card's length bound): an outbox retry
    // of it is answered as the duplicate, like the refusals above.
    let payload: Record<string, any> | null;
    try {
      payload = cardPayloadForSend(
        kind,
        input.payload,
        input.system_originated !== true,
      );
    } catch (refusal) {
      const replay = await committedReplay();
      if (replay) return replay;
      throw refusal;
    }

    // A role picker hands out roles, so it is an officer's post that lists
    // only marked roles. A replay of one that already committed is answered
    // as the duplicate, as the module gate's is, so a role unmarked or a
    // grant lost since never fails a card that is already in the channel.
    if (kind === 'role_picker') {
      try {
        if (!input.assertRolePicker) {
          throw new NotAllowedError(
            'Only officers who manage roles can post a role picker',
          );
        }
        await input.assertRolePicker(
          (payload as { role_ids: string[] }).role_ids,
        );
      } catch (refusal) {
        const replay = await committedReplay();
        if (replay) return replay;
        throw refusal;
      }
    }

    // Between chapters no one chapter's switch decides what can be sent.
    const gatedModule = channel.seat ? undefined : MODULE_GATED_KINDS[kind];
    if (
      gatedModule &&
      !isModuleEnabled(input.enabled_modules ?? null, gatedModule)
    ) {
      const replay = await committedReplay();
      if (replay) return replay;
      assertModuleEnabled(input.enabled_modules ?? null, gatedModule);
    }

    // Authoritative, and deliberately not a client responsibility: a mention
    // overrides a per-channel mute in the push rules, so a client-supplied
    // list would let any member force a push to any other member in a channel
    // they had muted on purpose. `ChatMentionService` owns the rules,
    // including that a reply mentions the author it quotes (#3844).
    // Only the picks the cleaned body still writes are read or kept.
    const mentionPicks = mentionPicksIn(
      input.content,
      input.mention_picks ?? [],
    );
    const { mentions, rolePicks } = channel.seat
      ? await this.mentions.resolveForSharedSend(
          channel,
          input.sender_id,
          input.content,
          replyTo,
          mentionPicks,
          threadRoot,
        )
      : await this.mentions.resolveForSend(
          input.chapter_id,
          input.sender_id,
          input.content,
          channel,
          replyTo,
          mentionPicks,
        );

    // Auto-follow BEFORE the insert, so the push worker, which reacts to the
    // insert, already finds the follows it decides by: the sender (whose own
    // reply re-follows an unfollow, never a mute), the root's author on the
    // first reply only, and everyone mentioned. `ensureFollowing` adds rows
    // only for members with none, so it never undoes a mute or an unfollow.
    // Idempotent, so a retried send that turns out to be a duplicate costs
    // nothing.
    if (threadRoot) {
      await this.threads.followOnReply(
        threadRoot.id,
        input.channel_id,
        input.sender_id,
      );
      const isFirstReply = (threadRoot.thread_reply_count ?? 0) === 0;
      await this.threads.ensureFollowing(threadRoot.id, input.channel_id, [
        ...(isFirstReply && threadRoot.sender_id ? [threadRoot.sender_id] : []),
        ...mentions,
      ]);
    }

    // Last before the insert, so a send that is refused above costs no read.
    // The stored files first: one refused for its size is never read back,
    // and a preview copy it drops is neither stripped nor stored.
    attachments = await this.attachments.checkStoredFiles(attachments);
    await this.attachments.stripPhotoMetadata(attachments);
    // Those can take seconds, and other chapters read what is stored here: a
    // place lost or a stop made meanwhile still refuses it.
    if (channel.seat && attachments.length > 0) {
      await this.channelAccess.assertChannelAccess(
        input.channel_id,
        input.chapter_id,
        input.sender_id,
        threadRootId ? 'thread' : 'post',
        { between: input.between },
      );
    }

    // A link between chapters is never queued, so there is none to wake for.
    const wakeLinkPreview = (content: string) => {
      if (!channel.seat) this.linkPreviews.wake(content);
    };
    let message: ChatMessage;
    const deduplicated = false;
    try {
      message = await this.messageRepo.create({
        channel_id: input.channel_id,
        sender_id: input.sender_id,
        content: input.content,
        type: 'TEXT',
        kind,
        payload,
        client_message_id: input.client_message_id ?? null,
        reply_to_id: input.reply_to_id ?? null,
        thread_root_id: threadRootId,
        // `attachment_count` is a COUNT, not a copy — `chat_message_attachments`
        // stays the source of truth. It rides on the message row because a
        // `postgres_changes` echo cannot carry a join, so it is the only way a
        // client receiving a live message learns that it should ask for
        // attachments. Without it a file-only message renders as an empty bubble
        // for everyone except its sender. `attachment_photos` rides beside it
        // for the same reason: each photo's size, so a reader draws its box
        // before the attachments read returns (#3879), and
        // `attachment_videos` beside that on a message with a video (#3478).
        // Both keys are the server's: a client's own copies are dropped, so a
        // text message can't claim files, or photo boxes, it doesn't have.
        metadata: {
          ...clientMetadata(input.metadata),
          ...(attachments.length > 0 ? attachmentMetadataOf(attachments) : {}),
          ...(gif ? { gif } : {}),
          ...(mentionPicks.length > 0 ? { mention_picks: mentionPicks } : {}),
          // The roles, tiers and groups the body reached, by id (#7612): the
          // server's own resolve, picked or typed, so every new message that
          // names one carries it and a rename can't lose it.
          ...(rolePicks.length > 0 ? { role_picks: rolePicks } : {}),
        },
        mentions,
        ...(channel.seat ? { from_chapter_id: channel.seat.chapter_id } : {}),
        ...(input.forwarded_from
          ? { forwarded_from: input.forwarded_from }
          : {}),
      });
    } catch (error) {
      if (
        error instanceof ChatMessageDuplicateError &&
        input.client_message_id
      ) {
        const existing = await this.messageRepo.findByClientMessageId(
          input.channel_id,
          input.sender_id,
          input.client_message_id,
        );
        if (!existing) {
          throw error;
        }
        // Deleted since it committed: answer the tombstone, and repair nothing.
        // Its attachments were purged with it, and re-writing their rows or
        // count would draw dead files on a message that is gone.
        if (existing.is_deleted) {
          return {
            message: redactDeletedMessage(existing),
            deduplicated: true,
          };
        }
        // The first attempt's insert queued its link but never reached the
        // wake below, nor may it have reached the request it answers.
        wakeLinkPreview(existing.content);
        await this.acceptWhatTheyAsked(channel, input);
        // A retry reaches here when the FIRST attempt committed the message and
        // then failed — which is exactly the case where the attachments were
        // never written. Returning the existing row without them would make the
        // failure permanent: no later retry gets past the duplicate error, so
        // the files would stay unreachable forever. The write is idempotent on
        // `(message_id, bucket, storage_path)`, so re-running it is safe.
        await this.attachments.persistAttachments(
          existing.id,
          input.channel_id,
          attachments,
        );
        if (attachments.length === 0) {
          return { message: existing, deduplicated: true };
        }
        // And re-stamp the count. The failed first attempt cleared it (see
        // `persistAttachments`), so without this the rows and the storage
        // object exist while every client reads `attachment_count: 0` and
        // renders nothing — the same unreachable-file end state, reached the
        // long way round. The photo geometry was cleared with it.
        const restored = await this.messageRepo.update(existing.id, {
          metadata: {
            ...(existing.metadata ?? {}),
            ...attachmentMetadataOf(attachments),
          },
        });
        return { message: restored, deduplicated: true };
      }
      if (error instanceof ChatFirstTextError) {
        throw firstTextRefusal(this.analytics, input.chapter_id, error.reason);
      }
      throw error;
    }

    // The insert's trigger has queued its link, if it has one.
    wakeLinkPreview(message.content);
    await this.acceptWhatTheyAsked(channel, input);

    await this.attachments.persistAttachments(
      message.id,
      input.channel_id,
      attachments,
    );

    // Your own reply is read: without this the thread you just wrote in would
    // count your reply's predecessors as new. Best-effort, like the channel
    // read's notification clear: a stale count must not fail a committed send.
    if (threadRoot) {
      await this.threads
        .markRead(
          threadRoot.id,
          input.channel_id,
          input.sender_id,
          message.created_at,
        )
        .catch((error: unknown) =>
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'chat-thread-send-marks-read',
            message: `Could not mark thread ${threadRoot.id} read after a send`,
            error,
          }),
        );
    }

    // No push is sent from here. The push worker handles every
    // `chat_messages` insert, this one included, and is the only chat push
    // path (#2771): it applies the member's per-channel level, presence, and
    // the block and read filters. A second path here used to push
    // DMs and announcements again on top of it, and ignored a muted DM.

    // Funnel step 4 (#267): the chapter's first *human* message. Server-
    // originated posts are excluded — the onboarding welcome message would
    // otherwise mark every chapter as having chatted the moment it was
    // created, which is the one thing this step must not report. The
    // deduplicated path returns above, so a client retry cannot count twice
    // either. One between chapters says nothing about the chapter's own chat.
    if (input.system_originated !== true && !channel.seat) {
      await this.activation.record(
        input.chapter_id,
        'activation-first-chat-message',
        { kind },
      );
    }

    return {
      message,
      deduplicated,
      ...(channel.type === 'SHARED_DM' && { direct: true }),
    };
  }

  /**
   * Writing to someone at another chapter accepts the request they sent the
   * writer, in whichever conversation the two have. The message has landed, so
   * this never fails the send.
   */
  private async acceptWhatTheyAsked(
    channel: OpenedChannel,
    input: Pick<SendMessageInput, 'chapter_id' | 'channel_id' | 'sender_id'>,
  ): Promise<void> {
    if (channel.type !== 'SHARED_DM') return;
    try {
      const accepted = await this.shared.acceptRequestByWriting(
        input.sender_id,
        input.channel_id,
      );
      if (!accepted) return;
      void this.analytics.trackForChapter(
        'shared-request-accepted',
        input.chapter_id,
        { how: 'wrote' },
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-send-accepts-request',
        message: `Could not accept a request answered in channel ${input.channel_id}`,
        error,
      });
    }
  }

  /**
   * The root of a thread reply: a timeline message in this channel, in a
   * channel that takes threads (#3785, spec/behavior/chat/README.md § Message
   * threads). A thread never nests, a 1:1 DM has no threads in slice 1, and a
   * thread reply is never also a quote-reply.
   */
  /**
   * A send's quote and thread, checked against the channel it posts in: the
   * one place their rules live, for a send now and a send scheduled for later
   * (#4971), which checks when it is scheduled and the send checks again.
   * The caller has already authorized the channel (as `thread` for a thread
   * reply). Answers the messages the targets name.
   */
  async assertSendTargets(
    channel: OpenedChannel,
    targets: { reply_to_id: string | null; thread_root_id: string | null },
  ): Promise<{ threadRoot: ChatMessage | null; replyTo: ChatMessage | null }> {
    const threadRoot = targets.thread_root_id
      ? await this.assertThreadRoot(channel, targets.thread_root_id, targets)
      : null;

    let replyTo: ChatMessage | null = null;
    if (targets.reply_to_id) {
      // A quote reply is a post: whoever may post here may quote (#3722),
      // which the caller's channel check already decided.
      replyTo = await this.messageRepo.findById(targets.reply_to_id);
      if (
        !replyTo ||
        replyTo.channel_id !== channel.id ||
        !channelShows(channel, replyTo.created_at)
      ) {
        throw new InvalidInputError(
          'reply_to_id must reference a message in the same channel',
        );
      }
      // A quote in the timeline cannot point into a thread, whose replies the
      // timeline never shows (#3785).
      if (replyTo.thread_root_id) {
        throw new InvalidInputError(
          'reply_to_id cannot reference a reply inside a thread',
        );
      }
    }
    return { threadRoot, replyTo };
  }

  private async assertThreadRoot(
    channel: OpenedChannel,
    rootId: string,
    input: { reply_to_id?: string | null },
  ): Promise<ChatMessage> {
    if (!channelAllowsThreads(channel)) {
      throw new InvalidInputError('This channel does not take threads');
    }
    if (input.reply_to_id) {
      throw new InvalidInputError(
        'A thread reply cannot also quote-reply; send one or the other',
      );
    }
    const root = await this.messageRepo.findById(rootId);
    if (
      !root ||
      root.channel_id !== channel.id ||
      !channelShows(channel, root.created_at)
    ) {
      throw new InvalidInputError(
        'thread_root_id must reference a message in the same channel',
      );
    }
    if (root.thread_root_id) {
      throw new InvalidInputError(
        'A thread cannot be started on a thread reply',
      );
    }
    // An imported archive row is hard-deleted when its import is purged, and
    // the purge would take the members' replies with it (the foreign key
    // cascades). Threading imported history is slice 3 (#3785).
    if (root.kind === 'imported') {
      throw new InvalidInputError('An imported message cannot be threaded');
    }
    return root;
  }
}

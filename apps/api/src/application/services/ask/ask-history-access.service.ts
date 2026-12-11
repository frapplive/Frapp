import { Inject, Injectable, Logger } from '@nestjs/common';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  BACKWORK_RESOURCE_REPOSITORY,
  type IBackworkResourceRepository,
} from '#domain/repositories/backwork.repository.interface';
import {
  CHAT_MEMBER_BLOCK_REPOSITORY,
  type IChatMemberBlockRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import {
  CHAT_CATCH_UP_REPOSITORY,
  type IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';
import type { AskConversationOwner } from '#domain/repositories/ask-history.repository.interface';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { ChannelAccessService } from '../channel-access.service';
import { CorpusRetrievalService } from '../corpus/corpus-retrieval.service';
import { RbacService } from '../rbac.service';
import { AGENT_READ_TOOLS, type AgentReadTool } from './agent/agent-tool';
import type { AskHistoryRead } from './ask-history-reads';
import {
  ASK_TOOLS,
  toolsMemberMayUse,
  type AgentToolSpec,
  type AskTool,
} from './ask-tool';

/**
 * What one open decides for a saved turn:
 * - `keep`: every read still passes, shown as it was.
 * - `remove`: a read no longer passes. The answer is taken out for good.
 * - `withhold`: a check could not be read (a database error). The answer is
 *   not shown in this response, and nothing is saved, so the next open asks
 *   again.
 */
export type AskHistoryVerdict = 'keep' | 'remove' | 'withhold';

/** What one saved turn read, as the check needs it. */
export interface AskHistoryTurnReads {
  reads: readonly AskHistoryRead[];
  /** Whose channel messages it read (the row's `chat_author_ids`). */
  authorIds: readonly string[];
}

/** Backwork's own read rule: `GET /v1/backwork/:id`'s permission and module. */
const BACKWORK_RULE: AgentToolSpec = {
  name: 'backwork',
  description: '',
  permission: SystemPermissions.BACKWORK_UPLOAD,
  alsoPermittedBy: [SystemPermissions.BACKWORK_ADMIN],
  module: 'backwork',
  effect: 'read',
};

/** A lookup's answer, or null when it could not be read. */
type Lookup<T> = T | null;

/**
 * Ask History's check on each open (#7425, Paul's pick of 2026-12-11;
 * `spec/behavior/ai.md` § One conversation): the rule a live answer follows,
 * as the asker at the time, held for a kept answer too. Each read a saved
 * turn names is asked again, as its owner in that chapter, through the same
 * rules the live read used:
 *
 * - a message: its channel still in the owner's channel list
 *   (`filterAccessibleChannelIds`), and the message still one the chat
 *   index would read (`locateMessages`: written by a member, not deleted,
 *   in a chapter channel of this chapter, not under a recruitment card) and
 *   still in that channel;
 * - a document or minutes: the corpus source's own `readableBy`, which
 *   leaves out anything gone;
 * - backwork: still published in the chapter, and the owner still holds
 *   backwork's permission with its module on;
 * - a live read: the owner still may use that tool (`toolsMemberMayUse`). A
 *   name no tool has fails;
 * - and nobody whose messages it read is someone the owner has blocked.
 *
 * One batched read per kind for the whole chat, never one per turn. A
 * lookup that fails is reported and leaves the turns that needed it
 * `withhold`, never `keep` and never `remove`.
 */
@Injectable()
export class AskHistoryAccessService {
  private readonly logger = new Logger(AskHistoryAccessService.name);
  private readonly toolsByName: ReadonlyMap<string, AgentToolSpec>;

  constructor(
    private readonly channels: ChannelAccessService,
    @Inject(CHAT_CATCH_UP_REPOSITORY)
    private readonly messages: Pick<IChatCatchUpRepository, 'locateMessages'>,
    @Inject(CHAT_MEMBER_BLOCK_REPOSITORY)
    private readonly blocks: Pick<
      IChatMemberBlockRepository,
      'findBlockedUserIds'
    >,
    private readonly corpus: CorpusRetrievalService,
    @Inject(BACKWORK_RESOURCE_REPOSITORY)
    private readonly backwork: Pick<IBackworkResourceRepository, 'findByIds'>,
    private readonly rbac: RbacService,
    @Inject(ASK_TOOLS) tools: readonly AskTool[],
    @Inject(AGENT_READ_TOOLS) agentTools: readonly AgentReadTool[],
  ) {
    this.toolsByName = new Map(
      [...tools, ...agentTools]
        .filter((tool) => tool.effect === 'read')
        .map((tool) => [tool.name, tool]),
    );
  }

  /** One verdict per turn, in the order given. */
  async check(
    owner: AskConversationOwner,
    enabledModules: Record<string, boolean> | null,
    turns: readonly AskHistoryTurnReads[],
  ): Promise<AskHistoryVerdict[]> {
    const reads = turns.flatMap((turn) => turn.reads);
    const idsOf = <K extends AskHistoryRead['type']>(
      type: K,
      pick: (read: Extract<AskHistoryRead, { type: K }>) => string | null,
    ): string[] => [
      ...new Set(
        reads.flatMap((read) => {
          if (read.type !== type) return [];
          const id = pick(read as Extract<AskHistoryRead, { type: K }>);
          return id ? [id] : [];
        }),
      ),
    ];
    const channelIds = idsOf('message', (read) => read.channel_id);
    const messageIds = idsOf('message', (read) => read.message_id);
    const documentIds = idsOf('document', (read) => read.document_id);
    const meetingIds = idsOf('meeting', (read) => read.meeting_id);
    const backworkIds = idsOf('backwork', (read) => read.backwork_id);
    const needsPermissions = reads.some(
      (read) => read.type === 'tool' || read.type === 'backwork',
    );
    const needsBlocks = turns.some((turn) => turn.authorIds.length > 0);
    const { chapterId, userId } = owner;

    const [open, found, documents, minutes, published, held, blocked] =
      await Promise.all([
        this.lookup(
          'channels',
          channelIds.length > 0,
          () =>
            this.channels.filterAccessibleChannelIds(
              chapterId,
              userId,
              channelIds,
            ),
          new Set<string>(),
        ),
        this.lookup(
          'messages',
          messageIds.length > 0,
          async () => {
            const places = await this.messages.locateMessages({
              chapterId,
              messageIds,
            });
            return new Map(
              [...places].map(([id, place]) => [id, place.channel_id]),
            );
          },
          new Map<string, string>(),
        ),
        this.lookup(
          'documents',
          documentIds.length > 0,
          () =>
            this.corpus.readableAmong(
              chapterId,
              userId,
              'chapter_document',
              documentIds,
            ),
          new Set<string>(),
        ),
        this.lookup(
          'minutes',
          meetingIds.length > 0,
          () =>
            this.corpus.readableAmong(
              chapterId,
              userId,
              'meeting_minutes',
              meetingIds,
            ),
          new Set<string>(),
        ),
        this.lookup(
          'backwork',
          backworkIds.length > 0,
          async () => {
            const rows = await this.backwork.findByIds(backworkIds, chapterId);
            return new Set(rows.map((row) => row.id));
          },
          new Set<string>(),
        ),
        this.lookup(
          'permissions',
          needsPermissions,
          async () => {
            return new Set(
              await this.rbac.getEffectivePermissions(chapterId, userId),
            );
          },
          new Set<string>(),
        ),
        this.lookup(
          'blocks',
          needsBlocks,
          async () => {
            return new Set(
              await this.blocks.findBlockedUserIds(chapterId, userId),
            );
          },
          new Set<string>(),
        ),
      ]);

    const mayUse = (rule: AgentToolSpec): boolean | undefined =>
      held === null
        ? undefined
        : toolsMemberMayUse([rule], held, enabledModules).length === 1;
    const has = (set: Lookup<ReadonlySet<string>>, id: string) =>
      set === null ? undefined : set.has(id);

    /** True: passes. False: fails. Undefined: could not be read. */
    const passes = (read: AskHistoryRead): boolean | undefined => {
      switch (read.type) {
        case 'message': {
          if (read.channel_id === null) return false;
          const channel = has(open, read.channel_id);
          if (channel === false) return false;
          if (read.message_id === null) return channel;
          if (found === null) return undefined;
          if (found.get(read.message_id) !== read.channel_id) return false;
          return channel;
        }
        case 'document':
          return has(documents, read.document_id);
        case 'meeting':
          return has(minutes, read.meeting_id);
        case 'backwork': {
          const exists = has(published, read.backwork_id);
          if (exists === false) return false;
          const permitted = mayUse(BACKWORK_RULE);
          if (permitted === false) return false;
          return exists === undefined || permitted === undefined
            ? undefined
            : true;
        }
        case 'tool': {
          const tool = this.toolsByName.get(read.name);
          return tool ? mayUse(tool) : false;
        }
        default:
          // A kind this server does not know can't be checked, so it fails.
          return false;
      }
    };

    return turns.map((turn) => {
      let unknown = false;
      for (const read of turn.reads) {
        const result = passes(read);
        if (result === false) return 'remove';
        if (result === undefined) unknown = true;
      }
      if (turn.authorIds.length > 0) {
        if (blocked === null) unknown = true;
        else if (turn.authorIds.some((id) => blocked.has(id))) return 'remove';
      }
      return unknown ? 'withhold' : 'keep';
    });
  }

  /**
   * A batched read, or null when it failed (reported, with no ids or text).
   * One that is not needed is never made, and answers `empty`.
   */
  private async lookup<T>(
    what: string,
    needed: boolean,
    read: () => Promise<T>,
    empty: T,
  ): Promise<Lookup<T>> {
    if (!needed) return empty;
    try {
      return await read();
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-history-access',
        message: `Ask History: the ${what} check could not be read; answers that need it are withheld`,
        tags: { check: what },
        error,
      });
      return null;
    }
  }
}

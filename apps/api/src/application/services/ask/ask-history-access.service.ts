import { Inject, Injectable, Logger } from '@nestjs/common';
import { isModuleEnabled } from '@repo/validation';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import type { AskConversationOwner } from '#domain/repositories/ask-history.repository.interface';
import {
  BACKWORK_RESOURCE_REPOSITORY,
  type IBackworkResourceRepository,
} from '#domain/repositories/backwork.repository.interface';
import {
  CHAT_CATCH_UP_REPOSITORY,
  type IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';
import {
  CHAT_MEMBER_BLOCK_REPOSITORY,
  type IChatMemberBlockRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import { chunkIds } from '#domain/utils/chunk-ids';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { ChannelAccessService } from '../channel-access.service';
import { CorpusRetrievalService } from '../corpus/corpus-retrieval.service';
import { EventService } from '../event.service';
import { MeetingService } from '../meeting.service';
import { RbacService } from '../rbac.service';
import { mayReadTask } from '#domain/utils/task-read';
import { TaskReadService } from '../task-read.service';
import { TaskAudienceService } from '../task-audience.service';
import { AGENT_READ_TOOLS, type AgentReadTool } from './agent/agent-tool';
import type { AskHistoryRead } from './ask-history-reads';
import { toolsMemberMayUse, type AgentToolSpec } from './ask-tool';
import { NotFoundError } from '#domain/errors/domain-error';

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

/** What one open found out about a chat's saved turns. */
export interface AskHistoryCheck {
  /** One per turn, in the order given. */
  verdicts: AskHistoryVerdict[];
  /** The first message of the thread each reply read is in, by reply id. */
  threadRoots: ReadonlyMap<string, string>;
}

/** The live tool whose rule a backwork file is read by. */
const BACKWORK_TOOL = 'find_backwork';
/** A task's lookup value when the member reads it as assignee or follower. */
const READS_TASK = 'reads';

/** A set of ids, or null when it could not be read. */
type Found = ReadonlyMap<string, string | null> | null;

/**
 * Ask History's check on each open (#7425, Paul's pick of 2026-12-11;
 * `spec/behavior/ai.md` § Threads): the rule a live answer follows,
 * as the asker at the time, held for a kept answer too. Each read a saved
 * turn names is asked again, as its owner in that chapter, through the same
 * rules the live read used:
 *
 * - a channel, and a message in it: the channel still in the owner's
 *   channel list (`filterAccessibleChannelIds`), and the message still one
 *   the chat index would read (`locateMessages`: written by a member, not
 *   deleted, in a chapter channel of this chapter, not under a recruitment
 *   card) and still in that channel;
 * - a document: the library's own rule (the corpus source's `readableBy`,
 *   which leaves out anything gone), with the documents module on;
 * - minutes: `MeetingService.readableAmong`, the rule every minutes read
 *   uses (a draft its author or a minutes officer may read passes), with the
 *   meetings module on;
 * - an event: still on the owner's calendar (`findVisibleByIds`), with the
 *   events module on;
 * - a task: still there, and the owner's own or theirs to manage, with the
 *   tasks module on;
 * - backwork: still published in the chapter, and the owner may still use
 *   the backwork read (`find_backwork`'s permission and module);
 * - a live read: the owner may still use that tool (`toolsMemberMayUse`),
 *   and still holds the officer permission it needed, if any. A name no tool
 *   has fails;
 * - and nobody whose messages it read is someone the owner has blocked.
 *
 * One call per kind for the whole chat, never one per turn, each split into
 * chunks so a long chat's ids never overflow a request. A lookup that fails
 * is reported and leaves the turns that needed it `withhold`, never `keep`
 * and never `remove`.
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
    private readonly meetings: MeetingService,
    private readonly events: EventService,
    private readonly taskReads: TaskReadService,
    private readonly taskAudiences: TaskAudienceService,
    @Inject(BACKWORK_RESOURCE_REPOSITORY)
    private readonly backwork: Pick<IBackworkResourceRepository, 'findByIds'>,
    private readonly rbac: RbacService,
    @Inject(AGENT_READ_TOOLS) agentTools: readonly AgentReadTool[],
  ) {
    const byName = new Map<string, AgentToolSpec>(
      agentTools
        .filter((tool) => tool.effect === 'read')
        .map((tool) => [tool.name, tool]),
    );
    // A turn saved by the one-shot Ask, before the tool loop was the only
    // way to answer, can name its points read by that read's old name. Same
    // route, same rule.
    const standings = byName.get('points_standings');
    if (standings) byName.set('points_leaderboard', standings);
    this.toolsByName = byName;
  }

  /** One verdict per turn, and the thread each reply they read is in. */
  async check(
    owner: AskConversationOwner,
    enabledModules: Record<string, boolean> | null,
    turns: readonly AskHistoryTurnReads[],
  ): Promise<AskHistoryCheck> {
    const threadRoots = new Map<string, string>();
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
    const needsPermissions = reads.some(
      (read) =>
        read.type === 'tool' ||
        read.type === 'backwork' ||
        read.type === 'task',
    );
    const needsBlocks = turns.some((turn) => turn.authorIds.length > 0);
    const { chapterId, userId } = owner;
    const ids = (set: Iterable<string>) =>
      new Map([...set].map((id) => [id, null]));

    const [
      open,
      found,
      documents,
      minutes,
      visibleEvents,
      tasks,
      published,
      held,
      blocked,
    ] = await Promise.all([
      this.lookup(
        'channels',
        idsOf('message', (r) => r.channel_id),
        (chunk) =>
          this.channels
            .filterAccessibleChannelIds(chapterId, userId, chunk)
            .then(ids),
      ),
      this.lookup(
        'messages',
        idsOf('message', (r) => r.message_id),
        (chunk) =>
          this.messages
            .locateMessages({ chapterId, messageIds: chunk })
            .then((places) => {
              for (const [id, { thread_root_id }] of places) {
                if (thread_root_id) threadRoots.set(id, thread_root_id);
              }
              return new Map(
                [...places].map(([id, place]) => [id, place.channel_id]),
              );
            }),
      ),
      this.lookup(
        'documents',
        idsOf('document', (r) => r.document_id),
        (chunk) =>
          this.corpus
            .readableAmong(chapterId, userId, 'chapter_document', chunk)
            .then(ids),
      ),
      this.lookup(
        'minutes',
        idsOf('meeting', (r) => r.meeting_id),
        (chunk) =>
          this.meetings.readableAmong(chapterId, userId, chunk).then(ids),
      ),
      this.lookup(
        'events',
        idsOf('event', (r) => r.event_id),
        (chunk) =>
          this.events
            .findVisibleByIds(chunk, chapterId, userId)
            .then((rows) => ids(rows.map((row) => row.id))),
      ),
      // A task is read only from what the member had open or attached, a
      // few per turn at most, so one read each is few. Each answers whether
      // the member reads it as its assignee or a follower (`mayReadTask`,
      // #5473); a `tasks:manage` holder is decided below, from `held`.
      this.lookup(
        'tasks',
        idsOf('task', (r) => r.task_id),
        async (chunk) => {
          let follows: Promise<string[]> | null = null;
          const rows = await Promise.all(
            chunk.map(async (id) => {
              try {
                const task = await this.taskReads.findById(id, chapterId);
                const reads = await mayReadTask(
                  task,
                  userId,
                  false,
                  () =>
                    (follows ??= this.taskAudiences.followEntriesOf(
                      chapterId,
                      userId,
                    )),
                );
                return [[id, reads ? READS_TASK : null] as const];
              } catch (error) {
                if (error instanceof NotFoundError) return [];
                throw error;
              }
            }),
          );
          return new Map(rows.flat());
        },
      ),
      this.lookup(
        'backwork',
        idsOf('backwork', (r) => r.backwork_id),
        (chunk) =>
          this.backwork
            .findByIds(chunk, chapterId)
            .then((rows) => ids(rows.map((row) => row.id))),
      ),
      this.lookup('permissions', needsPermissions ? ['-'] : [], () =>
        this.rbac.getEffectivePermissions(chapterId, userId).then(ids),
      ),
      this.lookup('blocks', needsBlocks ? ['-'] : [], () =>
        this.blocks.findBlockedUserIds(chapterId, userId).then(ids),
      ),
    ]);

    const moduleOn = (key: string) => isModuleEnabled(enabledModules, key);
    const has = (set: Found, id: string) =>
      set === null ? undefined : set.has(id);
    const mayUse = (rule: AgentToolSpec | undefined): boolean | undefined => {
      if (!rule) return false;
      return held === null
        ? undefined
        : toolsMemberMayUse([rule], new Set(held.keys()), enabledModules)
            .length === 1;
    };
    const holds = (permission: string): boolean | undefined =>
      held === null ? undefined : held.has(WILDCARD) || held.has(permission);
    /** False wins over unknown, and unknown over true. */
    const all = (...results: Array<boolean | undefined>) =>
      results.includes(false)
        ? false
        : results.includes(undefined)
          ? undefined
          : true;

    /** True: passes. False: fails. Undefined: could not be read. */
    const passes = (read: AskHistoryRead): boolean | undefined => {
      switch (read.type) {
        case 'message': {
          if (read.channel_id === null) return false;
          const channel = has(open, read.channel_id);
          if (read.message_id === null) return channel;
          return all(
            channel,
            found === null
              ? undefined
              : found.get(read.message_id) === read.channel_id,
          );
        }
        case 'document':
          return all(moduleOn('documents'), has(documents, read.document_id));
        case 'meeting':
          return all(moduleOn('meetings'), has(minutes, read.meeting_id));
        case 'event':
          return all(moduleOn('events'), has(visibleEvents, read.event_id));
        case 'task': {
          if (!moduleOn('tasks')) return false;
          if (tasks === null) return undefined;
          if (!tasks.has(read.task_id)) return false;
          if (tasks.get(read.task_id) === READS_TASK) return true;
          return holds(SystemPermissions.TASKS_MANAGE);
        }
        case 'backwork':
          return all(
            has(published, read.backwork_id),
            mayUse(this.toolsByName.get(BACKWORK_TOOL)),
          );
        case 'tool':
          return all(
            mayUse(this.toolsByName.get(read.name)),
            read.permission ? holds(read.permission) : true,
          );
        default:
          // A kind this server does not know can't be checked, so it fails.
          return false;
      }
    };

    const verdicts = turns.map((turn): AskHistoryVerdict => {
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
    return { verdicts, threadRoots };
  }

  /**
   * A batched read by id, in chunks small enough for one request each, as
   * id → value. Null when any chunk failed (reported, with no ids or text).
   * A lookup with no ids is never made, and answers empty.
   */
  private async lookup(
    what: string,
    ids: readonly string[],
    read: (chunk: string[]) => Promise<ReadonlyMap<string, string | null>>,
  ): Promise<Found> {
    if (ids.length === 0) return new Map();
    try {
      const parts = await Promise.all(chunkIds([...ids]).map(read));
      return new Map(parts.flatMap((part) => [...part]));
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

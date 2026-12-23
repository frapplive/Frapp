import { Injectable, Logger } from '@nestjs/common';
import {
  ASK_ATTACHED_MAX,
  eventLimitsAudience,
  isModuleEnabled,
  type AskAttached,
  type AskAttachedKind,
  type AskAttachedShown,
  type AskFrom,
} from '@repo/validation';
import type { LanguageModelSource } from '#domain/adapters/language-model.interface';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import type { AskGivenRef } from '#domain/utils/ai-report-receipt';
import { EventService } from '../../event.service';
import { TaskReadService } from '../../task-read.service';
import { TaskAudienceService } from '../../task-audience.service';
import { channelRead, type AskHistoryRead } from '../ask-history-reads';
import { oneLine } from '../ask-lines';
import type { AgentToolContext } from './agent-tool';
import { ASK_FROM_SOURCE_TITLE } from './ask-agent-prompt';
import { quoted } from './tools-chapter/chapter-tool-kit';
import { eventHeadline } from './tools-chapter/event-lines';
import { dueWords } from './tools-chapter/task-lines';
import { ConversationScope } from './tools-conversations/conversation-scope';

/** What a post held back says of a record the member attached, by kind. */
const ATTACHED_LABEL: Record<AskAttachedKind, string> = {
  channel: 'A channel you attached',
  event: 'An event you attached',
  task: 'A task you attached',
};

/** One thing the member had open, as the model reads it. */
export interface AskFromPart {
  /** Read beside the question like the asker block: never cited. */
  source: LanguageModelSource;
  /** Who else may open it, for a post to a channel (#4713). */
  ref: AskGivenRef;
  /** What the asker is shown when it holds a post back. */
  label: string;
  /** The record's own name: a channel's without its `#`, an event's, a task's title. */
  name: string;
  /** What Ask History checks again on each open of a kept answer (#7425). */
  read: AskHistoryRead;
  /**
   * Set when the member attached it, or asked from it in a channel: the chip
   * a saved thread shows with the question.
   */
  attached?: AskAttachedShown;
}

/** How a record came with the question: the screen it was asked from, or the field's +. */
type AskFromHow = 'open' | 'attached';

/** One record to look up, and the block id it gets. */
interface AskFromWanted extends AskAttached {
  how: AskFromHow;
  /** `from:event`, then `from:event:2` for a second event, and so on. */
  sourceId: string;
}

/**
 * The records a question came with, in order: what the screen had open
 * (`from`, sent by builds from before attaching), then each attached one
 * (`attached`, the field's chips). The same record twice is read once, and
 * at most {@link ASK_ATTACHED_MAX} plus the open one are read.
 */
export function askFromWanted(
  from: AskFrom | null | undefined,
  attached: readonly AskAttached[] | null | undefined,
): AskFromWanted[] {
  const listed: { kind: AskAttachedKind; id: string; how: AskFromHow }[] = [
    ...(from?.channel_id
      ? [
          {
            kind: 'channel' as const,
            id: from.channel_id,
            how: 'open' as const,
          },
        ]
      : []),
    ...(from?.event_id
      ? [{ kind: 'event' as const, id: from.event_id, how: 'open' as const }]
      : []),
    ...(from?.task_id
      ? [{ kind: 'task' as const, id: from.task_id, how: 'open' as const }]
      : []),
    ...(attached ?? [])
      .slice(0, ASK_ATTACHED_MAX)
      .map((item) => ({ ...item, how: 'attached' as const })),
  ];
  const seen = new Set<string>();
  const ofKind = new Map<AskAttachedKind, number>();
  const wanted: AskFromWanted[] = [];
  for (const item of listed) {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const count = (ofKind.get(item.kind) ?? 0) + 1;
    ofKind.set(item.kind, count);
    wanted.push({
      ...item,
      sourceId:
        count === 1 ? `from:${item.kind}` : `from:${item.kind}:${count}`,
    });
  }
  return wanted;
}

/**
 * What the member had open when they asked (#4899): the channel they typed
 * in, or the event or task on screen, so "this channel", "here" and "this
 * event" mean something.
 *
 * **The app sends ids, and an id proves nothing.** Each is looked up as the
 * asker through the read its own screen uses, and one they cannot open is
 * dropped without a word: the channel must be in their channel list
 * (`GET /v1/channels`), the event must be one their calendar shows
 * (`GET /v1/events/:id`), and the task theirs or one a `tasks:manage`
 * holder may open (`GET /v1/tasks/:id`). So an id here can show a model
 * nothing its member could not see, and nothing about whether it exists
 * (`frapp-internal/security/ai-injection-controls.mdx` C2).
 *
 * What a model gets is a name and, for an event or a task, when it is: the
 * least that makes "this" mean something. Anything more it reads with a
 * tool, as the asker, and cites. A read that fails means an answer that
 * does not know where it was asked from, never no answer.
 */
@Injectable()
export class AskFromService {
  private readonly logger = new Logger(AskFromService.name);

  constructor(
    private readonly scope: ConversationScope,
    private readonly events: EventService,
    private readonly taskReads: TaskReadService,
    private readonly taskAudiences: TaskAudienceService,
  ) {}

  async read(
    from: AskFrom | null | undefined,
    context: AgentToolContext,
    attached?: readonly AskAttached[] | null,
  ): Promise<AskFromPart[]> {
    const held = context.permissions;
    // Every screen an id can come from is behind `members:view`.
    if (!held.has(WILDCARD) && !held.has(SystemPermissions.MEMBERS_VIEW)) {
      return [];
    }
    const on = {
      channel: true,
      event: isModuleEnabled(context.enabledModules, 'events'),
      task: isModuleEnabled(context.enabledModules, 'tasks'),
    } satisfies Record<AskAttachedKind, boolean>;
    const parts = await Promise.all(
      askFromWanted(from, attached)
        .filter((wanted) => on[wanted.kind])
        .map((wanted) =>
          this.part(wanted.kind, wanted.id, async () => {
            const part =
              wanted.kind === 'channel'
                ? await this.channel(wanted, context)
                : wanted.kind === 'event'
                  ? await this.event(wanted, context)
                  : await this.task(wanted, context);
            if (part === null) return part;
            const attached = {
              kind: wanted.kind,
              id: wanted.id,
              name: part.name,
            };
            if (wanted.how === 'attached') {
              return { ...part, attached, label: ATTACHED_LABEL[wanted.kind] };
            }
            // The channel a question was typed in is its thread's chip
            // (#8548). It is still "the channel you asked from".
            return wanted.kind === 'channel' ? { ...part, attached } : part;
          }),
        ),
    );
    return parts.flatMap((part) => part ?? []);
  }

  /** One lookup, which never takes the answer down with it. */
  private async part(
    what: string,
    id: string | undefined,
    read: () => Promise<AskFromPart | null>,
  ): Promise<AskFromPart | null> {
    if (!id) return null;
    try {
      return await read();
    } catch (error) {
      // Not found and not allowed look the same from here, on purpose.
      this.logger.debug(
        `Ask: the ${what} asked from was not read (${
          error instanceof Error ? error.name : 'unknown'
        })`,
      );
      return null;
    }
  }

  private async channel(
    wanted: AskFromWanted,
    context: AgentToolContext,
  ): Promise<AskFromPart | null> {
    const channel = (await this.scope.openChannels(context)).find(
      (open) => open.id === wanted.id,
    );
    // A name is its channel's managers' to choose, so it loses the quotes
    // that would let it end this line's own and start another.
    const name = oneLine(channel?.name).replace(
      /["'\u2018\u2019\u201c\u201d]/g,
      '',
    );
    if (!channel || !name) return null;
    return {
      source: {
        id: wanted.sourceId,
        title: `${ASK_FROM_SOURCE_TITLE}: a channel`,
        text:
          wanted.how === 'open'
            ? `The member is asking from the channel #${name}. "This channel" and "here" mean #${name}.`
            : `The member attached the channel #${name} to their question.`,
      },
      // Everyone who reads that channel knows its name; nobody else is
      // taken to.
      ref: { type: 'channel', id: channel.id },
      label: 'The channel you asked from',
      name,
      read: channelRead(channel.id),
    };
  }

  private async event(
    wanted: AskFromWanted,
    context: AgentToolContext,
  ): Promise<AskFromPart | null> {
    const event = await this.events.findById(
      wanted.id,
      context.chapterId,
      context.userId,
    );
    const said =
      wanted.how === 'open'
        ? `The member has this event open: ${eventHeadline(event, context)}. "This event" means it.`
        : `The member attached this event to their question: ${eventHeadline(event, context)}.`;
    return {
      source: {
        id: wanted.sourceId,
        title: `${ASK_FROM_SOURCE_TITLE}: an event`,
        text: `${said} To read more of it, open the event with the id event:${event.id}.`,
      },
      ref: {
        type: 'tool',
        name: 'from:event',
        reach: 'events',
        ...(eventLimitsAudience(event) ? { events: [event.id] } : {}),
      },
      label: 'The event you had open',
      name: oneLine(event.name),
      read: { type: 'event', event_id: event.id },
    };
  }

  private async task(
    wanted: AskFromWanted,
    context: AgentToolContext,
  ): Promise<AskFromPart | null> {
    const task = await this.taskReads.findById(wanted.id, context.chapterId);
    const held = context.permissions;
    // The one rule for who reads a task (#5473), the task page's: a
    // follower reads it too, so a followed task the + listed is read.
    const readable = await this.taskAudiences.mayRead(
      task,
      context.chapterId,
      context.userId,
      held.has(WILDCARD) || held.has(SystemPermissions.TASKS_MANAGE),
    );
    if (!readable) return null;
    const whose =
      task.assignee_id === context.userId
        ? 'It is their own task.'
        : 'It is assigned to someone else.';
    return {
      source: {
        id: wanted.sourceId,
        title: `${ASK_FROM_SOURCE_TITLE}: a task`,
        text:
          wanted.how === 'open'
            ? `The member has this task open: ${quoted(task.title)}, ${dueWords(task, context.timeZone)}. ${whose} "This task" means it.`
            : `The member attached this task to their question: ${quoted(task.title)}, ${dueWords(task, context.timeZone)}. ${whose}`,
      },
      // A task is its assignee's and the officers', never the channel's.
      ref: { type: 'tool', name: 'from:task', reach: 'asker' },
      label: 'The task you had open',
      name: oneLine(task.title),
      read: { type: 'task', task_id: task.id },
    };
  }
}

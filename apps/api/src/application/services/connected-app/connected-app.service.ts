import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spaceLink } from '@repo/validation';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import type { AiConnection } from '#domain/entities/ai-connection.entity';
import {
  AI_CONNECTION_REPOSITORY,
  type IAiConnectionRepository,
} from '#domain/repositories/ai-connection.repository.interface';
import {
  USER_SETTINGS_REPOSITORY,
  type IUserSettingsRepository,
} from '#domain/repositories/notification.repository.interface';
import {
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';
import { resolveAppOrigin } from '../../../infrastructure/email/invite-link.util';
import { logThrowable } from '../../../infrastructure/observability/log-throwable';
import { AnalyticsService } from '../analytics.service';
import { oneLine } from '../ask/ask-lines';
import { toolsMemberMayUse } from '../ask/ask-tool';
import { recipientTimeZone } from '../notification.service';
import { DEFAULT_PUSH_TIME_ZONE } from '../push-copy';
import { RbacService } from '../rbac.service';
import type { LiveConnection } from './ai-connection.service';
import { answerText, type AppAnswer } from './app-answer';
import type { AppTool, AppToolContext } from './app-tool';
import { EventAppTool } from './tools/event.tool';
import { MinutesAppTool } from './tools/minutes.tool';
import { CalendarAppTool } from './tools/calendar.tool';
import { SearchMinutesAppTool } from './tools/search-minutes.tool';
import { TasksAppTool } from './tools/tasks.tool';
import { RoleHoldersAppTool } from './tools/role-holders.tool';
import { YourWeekAppTool } from './tools/your-week.tool';

/** How a question ended, as it is recorded. */
type Outcome = 'answered' | 'failed' | 'switched_off';

/** One request from a connected app: what it may ask, and the asking. */
export interface ServedApp {
  tools: AppTool[];
  ask: (
    tool: AppTool,
    args: unknown,
  ) => Promise<{ answer: AppAnswer; text: string }>;
}

const switchedOff = (chapter: string) =>
  `This member's role in ${chapter} can't use connected AI apps right now. An officer can turn on "Connect AI apps" for it in Frapp.`;

const mayConnect = (held: ReadonlySet<string>) =>
  held.has(WILDCARD) || held.has(SystemPermissions.AI_CONNECT);

/** A connection used again this soon keeps the time already written. */
const USED_AGAIN_MS = 60_000;

/**
 * What a connected app may ask, answered as its member (#8039;
 * `spec/behavior/ai.md` § Connected AI apps). Each question is recorded: who,
 * which app and which question, never what was typed or answered.
 */
@Injectable()
export class ConnectedAppService {
  private readonly logger = new Logger(ConnectedAppService.name);
  private readonly tools: readonly AppTool[];
  private readonly appOrigin: string;

  constructor(
    week: YourWeekAppTool,
    tasks: TasksAppTool,
    event: EventAppTool,
    calendar: CalendarAppTool,
    minutes: MinutesAppTool,
    searchMinutes: SearchMinutesAppTool,
    roles: RoleHoldersAppTool,
    private readonly rbac: RbacService,
    private readonly analytics: AnalyticsService,
    @Inject(USER_SETTINGS_REPOSITORY)
    private readonly settings: IUserSettingsRepository,
    @Inject(AI_CONNECTION_REPOSITORY)
    private readonly connections: IAiConnectionRepository,
    config: ConfigService,
  ) {
    this.tools = [week, tasks, event, calendar, minutes, searchMinutes, roles];
    this.appOrigin = resolveAppOrigin(config);
  }

  /**
   * What one request may ask: the questions this member's roles and their
   * chapter's modules allow, and the way to ask them. While their roles can't
   * use a connected app, the questions stay listed and each is answered with
   * why, because an app shows a refused connection as broken and an empty one
   * as having nothing to say.
   */
  async serve(live: LiveConnection): Promise<ServedApp> {
    const held = new Set(
      await this.rbac.getEffectivePermissions(
        live.connection.chapter_id,
        live.connection.user_id,
      ),
    );
    return {
      tools: toolsMemberMayUse(
        this.tools,
        held,
        live.chapter.enabled_modules ?? null,
      ),
      ask: (tool, args) => this.ask(tool, args, live, held),
    };
  }

  /**
   * One question answered: the facts for the card, and the same in words. What
   * the app sent is checked here, so a question it got wrong is recorded too.
   */
  private async ask(
    tool: AppTool,
    args: unknown,
    { connection, chapter, member }: LiveConnection,
    held: ReadonlySet<string>,
  ): Promise<{ answer: AppAnswer; text: string }> {
    const now = new Date();
    const on = mayConnect(held);
    let outcome: Outcome = on ? 'failed' : 'switched_off';
    try {
      if (!on) {
        throw new NotAllowedError(switchedOff(oneLine(chapter.name)));
      }
      const asked = tool.input.safeParse(args);
      if (!asked.success) {
        throw new InvalidInputError(
          asked.error.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join(' '),
        );
      }
      const context: AppToolContext = {
        chapterId: connection.chapter_id,
        userId: connection.user_id,
        chapter,
        member,
        permissions: held,
        now,
        timeZone:
          recipientTimeZone(
            await this.settings.findByUser(connection.user_id),
          ) ?? DEFAULT_PUSH_TIME_ZONE,
      };
      const answer = await tool.run(asked.data, context);
      // Whatever chapter is open in Frapp, the link is for this one.
      answer.open.url = spaceLink(
        this.appOrigin,
        answer.open.url,
        connection.chapter_id,
      );
      outcome = 'answered';
      return { answer, text: answerText(answer, context) };
    } finally {
      this.record(connection, tool.name, outcome, now);
    }
  }

  private record(
    connection: AiConnection,
    tool: string,
    outcome: Outcome,
    at: Date,
  ): void {
    const took = Date.now() - at.getTime();
    this.logger.log(
      `connected-app: ${connection.app} asked ${tool} for member ${connection.user_id} in chapter ${connection.chapter_id} on connection ${connection.id}: ${outcome} in ${took} ms`,
    );
    void this.analytics.track('ai-app-tool-called', connection.user_id, {
      chapterId: connection.chapter_id,
      app: 'api',
      properties: { client: connection.app, tool, outcome, latency_ms: took },
    });
    const last = connection.last_used_at;
    if (last && at.getTime() - Date.parse(last) < USED_AGAIN_MS) return;
    this.connections
      .markUsed(connection, at.toISOString())
      .catch((error: unknown) => {
        logThrowable(
          this.logger,
          'warn',
          'connected-app: last use not saved',
          error,
        );
      });
  }
}

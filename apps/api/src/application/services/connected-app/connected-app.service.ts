import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiConnection } from '#domain/entities/ai-connection.entity';
import {
  AI_CONNECTION_REPOSITORY,
  type IAiConnectionRepository,
} from '#domain/repositories/ai-connection.repository.interface';
import {
  USER_SETTINGS_REPOSITORY,
  type IUserSettingsRepository,
} from '#domain/repositories/notification.repository.interface';
import { InvalidInputError } from '#domain/errors/domain-error';
import { resolveAppOrigin } from '../../../infrastructure/email/invite-link.util';
import { logThrowable } from '../../../infrastructure/observability/log-throwable';
import { AnalyticsService } from '../analytics.service';
import { toolsMemberMayUse } from '../ask/ask-tool';
import { recipientTimeZone } from '../notification.service';
import { DEFAULT_PUSH_TIME_ZONE } from '../push-copy';
import { RbacService } from '../rbac.service';
import type { LiveConnection } from './ai-connection.service';
import { answerText, type AppAnswer } from './app-answer';
import type { AppTool, AppToolContext } from './app-tool';
import { EventAppTool } from './tools/event.tool';
import { MinutesAppTool } from './tools/minutes.tool';
import { PastDueAppTool } from './tools/past-due.tool';
import { RoleHoldersAppTool } from './tools/role-holders.tool';
import { YourWeekAppTool } from './tools/your-week.tool';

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
    pastDue: PastDueAppTool,
    event: EventAppTool,
    minutes: MinutesAppTool,
    roles: RoleHoldersAppTool,
    private readonly rbac: RbacService,
    private readonly analytics: AnalyticsService,
    @Inject(USER_SETTINGS_REPOSITORY)
    private readonly settings: IUserSettingsRepository,
    @Inject(AI_CONNECTION_REPOSITORY)
    private readonly connections: IAiConnectionRepository,
    config: ConfigService,
  ) {
    this.tools = [week, pastDue, event, minutes, roles];
    this.appOrigin = resolveAppOrigin(config);
  }

  /** The questions this member's roles and their chapter's modules allow. */
  async toolsFor(live: LiveConnection): Promise<AppTool[]> {
    const held = await this.rbac.getEffectivePermissions(
      live.connection.chapter_id,
      live.connection.user_id,
    );
    return toolsMemberMayUse(
      this.tools,
      new Set(held),
      live.chapter.enabled_modules ?? null,
    );
  }

  /**
   * One question answered: the facts for the card, and the same in words. What
   * the app sent is checked here, so a question it got wrong is recorded too.
   */
  async ask(
    tool: AppTool,
    args: unknown,
    { connection, chapter, member }: LiveConnection,
  ): Promise<{ answer: AppAnswer; text: string }> {
    const now = new Date();
    let ok = false;
    try {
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
        now,
        timeZone:
          recipientTimeZone(
            await this.settings.findByUser(connection.user_id),
          ) ?? DEFAULT_PUSH_TIME_ZONE,
      };
      const answer = await tool.run(asked.data, context);
      answer.open.url = new URL(answer.open.url, this.appOrigin).toString();
      ok = true;
      return { answer, text: answerText(answer, context) };
    } finally {
      this.record(connection, tool.name, ok, now);
    }
  }

  private record(
    connection: AiConnection,
    tool: string,
    ok: boolean,
    at: Date,
  ): void {
    const took = Date.now() - at.getTime();
    this.logger.log(
      `connected-app: ${connection.app} asked ${tool} for member ${connection.user_id} in chapter ${connection.chapter_id} on connection ${connection.id}: ${ok ? 'answered' : 'failed'} in ${took} ms`,
    );
    void this.analytics.track('ai-app-tool-called', connection.user_id, {
      chapterId: connection.chapter_id,
      app: 'api',
      properties: { client: connection.app, tool, ok, latency_ms: took },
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

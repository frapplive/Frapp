import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AI_APPS,
  aiAppForCallback,
  type AiApp,
  type AiConnectStatus,
} from '@repo/validation';
import { aiConnectionEmails } from '../../../config/ai-connections-config';
import {
  APP_SIGN_IN_PROVIDER,
  type AppSignInRequest,
  type IAppSignInProvider,
} from '#domain/adapters/app-sign-in.interface';
import type { AiConnection } from '#domain/entities/ai-connection.entity';
import type { Chapter } from '#domain/entities/chapter.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  GoneError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import {
  AI_CONNECTION_REPOSITORY,
  type IAiConnectionRepository,
} from '#domain/repositories/ai-connection.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { AnalyticsService } from '../analytics.service';

const OVER = 'This link has expired. Start again from the app.';
const NOT_ALLOWED = "You can't connect an AI app here.";
const UNKNOWN_APP = "Frapp doesn't connect to this app.";

/** The member answering, with the token their request carried. */
export interface ConnectingMember {
  userId: string;
  /** The address Auth verified for this sign-in, or null. */
  email: string | null;
  token: string;
}

export interface ConnectRequestView {
  status: AiConnectStatus;
  app: AiApp | null;
  /** Set when there is nothing to ask: where the member goes now. */
  redirect_url: string | null;
}

/** A connection an app's token named, with the chapter it is for. */
export interface LiveConnection {
  connection: AiConnection;
  chapter: Chapter;
  member: Member;
}

/**
 * Connecting a member's own AI app to one chapter (#8039; `spec/behavior/ai.md`
 * § Connected AI apps). Supabase Auth holds the app's sign-in; the row here is
 * what says which chapter it reads, and an app with no row gets no token.
 */
@Injectable()
export class AiConnectionService {
  private readonly logger = new Logger(AiConnectionService.name);
  private readonly allowed = aiConnectionEmails();

  constructor(
    @Inject(AI_CONNECTION_REPOSITORY)
    private readonly connections: IAiConnectionRepository,
    @Inject(APP_SIGN_IN_PROVIDER) private readonly signIns: IAppSignInProvider,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    private readonly analytics: AnalyticsService,
  ) {}

  /** What the connect page opens on. */
  async open(
    requestId: string,
    member: ConnectingMember,
  ): Promise<ConnectRequestView> {
    await this.dropEndedApprovals(member);
    const request = await this.signIns.open(requestId, member.token);
    if (!request) throw new GoneError(OVER);
    const answered = 'redirectUrl' in request ? request.redirectUrl : null;
    const app =
      'redirectUrl' in request
        ? aiAppForCallback(request.redirectUrl)
        : this.appOf(request);
    if (answered && app) {
      return { status: 'answered', app, redirect_url: answered };
    }
    const status = !app
      ? 'unknown_app'
      : this.mayConnect(member.email)
        ? 'ask'
        : 'not_allowed';
    this.track('ai-app-connect-opened', member.userId, null, {
      client: app ?? 'unknown',
      status,
    });
    return { status, app, redirect_url: null };
  }

  /** Connects the app to the chapter; answers where the member goes next. */
  async approve(
    requestId: string,
    chapterId: string,
    member: ConnectingMember,
  ): Promise<string> {
    if (!this.mayConnect(member.email)) throw new NotAllowedError(NOT_ALLOWED);
    await this.assertMemberOf(chapterId, member.userId);
    const request = await this.signIns.open(requestId, member.token);
    if (!request) throw new GoneError(OVER);
    // Pressed twice, or answered in another tab.
    if ('redirectUrl' in request) return this.wayBack(request.redirectUrl);
    const app = this.appOf(request);
    if (!app) throw new InvalidInputError(UNKNOWN_APP);

    // The row first: Auth refuses the app a token until there is one, so a
    // failure between the two leaves things as they were.
    const before = await this.connections.findByClient(
      member.userId,
      request.clientId,
    );
    const connection = await this.connections.connect({
      chapter_id: chapterId,
      user_id: member.userId,
      client_id: request.clientId,
      app,
    });
    let redirectUrl: string | null;
    try {
      redirectUrl = await this.signIns.answer(requestId, member.token, true);
      if (!redirectUrl) throw new GoneError(OVER);
    } catch (error) {
      await (before
        ? this.connections.putBack(before, connection)
        : this.connections.remove(connection));
      throw error;
    }
    this.track('ai-app-connected', member.userId, chapterId, { client: app });
    return redirectUrl;
  }

  /** Not now: the app is told no, and the member goes back to it. */
  async decline(requestId: string, member: ConnectingMember): Promise<string> {
    const redirectUrl = await this.signIns.answer(
      requestId,
      member.token,
      false,
    );
    if (!redirectUrl) throw new GoneError(OVER);
    this.track('ai-app-connect-declined', member.userId, null, {
      client: aiAppForCallback(redirectUrl) ?? 'unknown',
    });
    return this.wayBack(redirectUrl);
  }

  /**
   * The connection an app's token names, or null once it has ended: the row is
   * gone (disconnected, left the chapter, account deleted) or the account may
   * no longer connect one. Asked on every question.
   */
  async live(connectionId: string): Promise<LiveConnection | null> {
    const connection = await this.connections.findById(connectionId);
    if (!connection) return null;
    const [chapter, member, user] = await Promise.all([
      this.chapters.findById(connection.chapter_id),
      this.members.findByUserAndChapter(
        connection.user_id,
        connection.chapter_id,
      ),
      this.users.findById(connection.user_id),
    ]);
    if (!chapter || !member || !user || !this.mayConnect(user.email)) {
      return null;
    }
    return { connection, chapter, member };
  }

  /**
   * Takes back approvals with no live connection behind them. Auth remembers an
   * approval and answers that client by itself next time, so a member who left
   * a chapter, or who may no longer connect one, would never see the page
   * again, and the app would get a sign-in that ends in a refusal.
   */
  private async dropEndedApprovals(member: ConnectingMember): Promise<void> {
    const [approved, connected] = await Promise.all([
      this.signIns.approvedClientIds(member.token),
      this.mayConnect(member.email)
        ? this.connections.clientIdsOf(member.userId)
        : ([] as string[]),
    ]);
    const ended = approved.filter((id) => !connected.includes(id));
    await Promise.all(ended.map((id) => this.signIns.revoke(id, member.token)));
  }

  /**
   * The app asking, or null for one Frapp doesn't connect. `openid` is refused
   * with it: that scope also hands the app the member's own sign-in
   * (`custom_access_token_hook`).
   */
  private appOf(request: AppSignInRequest): AiApp | null {
    const app = aiAppForCallback(request.callback);
    if (!app) return null;
    if (!request.scopes.includes('openid')) return app;
    this.logger.warn(
      `${AI_APPS[app].name} asked for openid, which Frapp never gives an app`,
    );
    return null;
  }

  /**
   * An address Auth answered with, code and all, or a refusal when it isn't an
   * app Frapp connects. Checked on every one: Auth remembers an approval by
   * client, not by address, so one approved for Claude's address is answered
   * to any other it registered, with nobody asked.
   */
  private wayBack(redirectUrl: string): string {
    if (!aiAppForCallback(redirectUrl)) {
      throw new InvalidInputError(UNKNOWN_APP);
    }
    return redirectUrl;
  }

  private mayConnect(email: string | null): boolean {
    return email !== null && this.allowed.has(email.trim().toLowerCase());
  }

  private async assertMemberOf(
    chapterId: string,
    userId: string,
  ): Promise<void> {
    const [chapter, member] = await Promise.all([
      this.chapters.findById(chapterId),
      this.members.findByUserAndChapter(userId, chapterId),
    ]);
    if (!member || !chapter || chapter.kind === 'council') {
      throw new NotFoundError('Chapter not found');
    }
  }

  private track(
    event: string,
    userId: string,
    chapterId: string | null,
    properties: Record<string, string>,
  ): void {
    void this.analytics.track(event, userId, {
      app: 'api',
      properties,
      ...(chapterId ? { chapterId } : {}),
    });
  }
}

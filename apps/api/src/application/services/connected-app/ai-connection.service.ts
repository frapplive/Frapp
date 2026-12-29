import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AI_APPS,
  aiAppForCallback,
  type AiApp,
  type AiConnectStatus,
} from '@repo/validation';
import {
  APP_SIGN_IN_PROVIDER,
  type AppSignInRequest,
  type IAppSignInProvider,
} from '#domain/adapters/app-sign-in.interface';
import { SystemPermissions } from '#domain/constants/permissions';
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
import { logThrowable } from '../../../infrastructure/observability/log-throwable';
import { AnalyticsService } from '../analytics.service';
import { LegalAcceptanceService } from '../legal-acceptance.service';
import { RbacService } from '../rbac.service';

const OVER = 'This link has expired. Start again from the app.';
const NOT_ALLOWED = "You can't connect an AI app here.";
const UNKNOWN_APP = "Frapp doesn't connect to this app.";

/** The member answering, with the token their request carried. */
export interface ConnectingMember {
  userId: string;
  token: string;
}

export interface ConnectRequestView {
  status: AiConnectStatus;
  app: AiApp | null;
  /** Set when there is nothing to ask: where the member goes now. */
  redirect_url: string | null;
  /** The chapters they may connect it to. */
  chapter_ids: string[];
  /** Whether connecting also agrees to the current Terms. */
  terms_due: boolean;
}

/** An app this member has connected to one chapter. */
export interface ConnectedApp {
  app: AiApp;
  connected_at: string;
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

  constructor(
    @Inject(AI_CONNECTION_REPOSITORY)
    private readonly connections: IAiConnectionRepository,
    @Inject(APP_SIGN_IN_PROVIDER) private readonly signIns: IAppSignInProvider,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    private readonly rbac: RbacService,
    private readonly legal: LegalAcceptanceService,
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
      return {
        status: 'answered',
        app,
        redirect_url: answered,
        chapter_ids: [],
        terms_due: false,
      };
    }
    const [chapterIds, terms] = await Promise.all([
      app && AI_APPS[app].offered ? this.chaptersToConnect(member.userId) : [],
      this.legal.status(member.userId),
    ]);
    const status = !app
      ? 'unknown_app'
      : chapterIds.length > 0
        ? 'ask'
        : 'not_allowed';
    this.track('ai-app-connect-opened', member.userId, null, {
      client: app ?? 'unknown',
      status,
    });
    return {
      status,
      app,
      redirect_url: null,
      chapter_ids: chapterIds,
      terms_due: terms.required,
    };
  }

  /** Connects the app to the chapter; answers where the member goes next. */
  async approve(
    requestId: string,
    chapterId: string,
    acceptTerms: boolean,
    member: ConnectingMember,
  ): Promise<string> {
    await this.assertMayConnect(chapterId, member.userId);
    const request = await this.signIns.open(requestId, member.token);
    if (!request) throw new GoneError(OVER);
    // Pressed twice, or answered in another tab.
    if ('redirectUrl' in request) return this.wayBack(request.redirectUrl);
    const app = this.appOf(request);
    if (!app) throw new InvalidInputError(UNKNOWN_APP);
    if (!AI_APPS[app].offered) throw new NotAllowedError(NOT_ALLOWED);
    await this.legal.requireOrAccept(member.userId, acceptTerms);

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
    // Opened first: Auth takes no answer to one that was let go of (`release`).
    const request = await this.signIns.open(requestId, member.token);
    if (!request || 'redirectUrl' in request) throw new GoneError(OVER);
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
   * Switch account: the request is let go of, so the account they sign in to
   * next can open it. Auth ties one to the first account that opens it.
   */
  async release(requestId: string, userId: string): Promise<void> {
    const released = await this.connections.releaseRequest(userId, requestId);
    this.track('ai-app-connect-released', userId, null, {
      outcome: released ? 'released' : 'expired',
    });
    if (!released) throw new GoneError(OVER);
  }

  /**
   * The apps this member has connected to one chapter, each once. One whose
   * sign-in has ended in Auth can't ask anything, so it isn't one of them.
   */
  async connected(chapterId: string, userId: string): Promise<ConnectedApp[]> {
    const apps = new Map<AiApp, string>();
    for (const row of await this.connections.findLive(userId)) {
      if (row.chapter_id !== chapterId) continue;
      const since = apps.get(row.app);
      if (!since || row.created_at < since) apps.set(row.app, row.created_at);
    }
    return [...apps].map(([app, connected_at]) => ({ app, connected_at }));
  }

  /**
   * Ends an app's connection to one chapter at once: its next question finds
   * no row. Reinstalled in the app, it can have more than one.
   */
  async disconnect(
    chapterId: string,
    app: AiApp,
    member: ConnectingMember,
  ): Promise<void> {
    const rows = (
      await this.connections.findByMember(chapterId, member.userId)
    ).filter((row) => row.app === app);
    if (rows.length === 0) return;
    await Promise.all(rows.map((row) => this.connections.remove(row)));
    this.track('ai-app-disconnected', member.userId, chapterId, {
      client: app,
    });
    // Tidying: `dropEndedApprovals` does it at the next connect if this can't.
    await Promise.all(
      rows.map((row) => this.signIns.revoke(row.client_id, member.token)),
    ).catch((error: unknown) =>
      logThrowable(
        this.logger,
        'warn',
        'ai-connection: an approval was not taken back',
        error,
      ),
    );
  }

  /**
   * The connection an app's token names, or null once it has ended: the row is
   * gone (disconnected, left the chapter, account deleted), or Frapp doesn't
   * offer that app any more. Asked on every question. Whether the chapter still allows one is `ConnectedAppService`'s,
   * since turning that back on brings the connection back.
   */
  async live(connectionId: string): Promise<LiveConnection | null> {
    const connection = await this.connections.findById(connectionId);
    if (!connection || !AI_APPS[connection.app].offered) return null;
    const [chapter, member] = await Promise.all([
      this.chapters.findById(connection.chapter_id),
      this.members.findByUserAndChapter(
        connection.user_id,
        connection.chapter_id,
      ),
    ]);
    if (!chapter || !member) return null;
    return { connection, chapter, member };
  }

  /**
   * Takes back approvals with no live connection behind them. Auth remembers an
   * approval and answers that client by itself next time, so a member who left
   * a chapter would never see the page again, and the app would get a sign-in
   * that ends in a refusal. One whose sign-in ended would go back to the old
   * chapter without being asked which.
   */
  private async dropEndedApprovals(member: ConnectingMember): Promise<void> {
    const [approved, live] = await Promise.all([
      this.signIns.approvedClientIds(member.token),
      this.connections.findLive(member.userId),
    ]);
    const connected = new Set(live.map((row) => row.client_id));
    const ended = approved.filter((id) => !connected.has(id));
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

  /** The member's chapters whose roles let them connect an app. */
  private async chaptersToConnect(userId: string): Promise<string[]> {
    const memberships = await this.members.findByUser(userId);
    const chapters = await this.chapters.findByIds(
      memberships.map(({ chapter_id }) => chapter_id),
    );
    const allowed = await Promise.all(
      chapters.map(
        async ({ id, kind }) =>
          kind !== 'council' && (await this.holdsIt(id, userId)),
      ),
    );
    return chapters.filter((_, index) => allowed[index]).map(({ id }) => id);
  }

  private holdsIt(chapterId: string, userId: string): Promise<boolean> {
    return this.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.AI_CONNECT,
    ]);
  }

  private async assertMayConnect(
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
    if (!(await this.holdsIt(chapterId, userId))) {
      throw new NotAllowedError(NOT_ALLOWED);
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

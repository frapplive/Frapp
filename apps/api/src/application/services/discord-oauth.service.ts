import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { logSafe } from '../../infrastructure/observability/log-safe';
import {
  DISCORD_OAUTH_CLIENT,
  DiscordApiError,
  DiscordNotConfiguredError,
  type IDiscordOAuthClient,
} from '#domain/adapters/discord.interface';
import {
  DISCORD_OAUTH_STATE_REPOSITORY,
  type IDiscordOAuthStateRepository,
} from '#domain/repositories/discord-oauth-state.repository.interface';
import type { DiscordOAuthState } from '#domain/entities/discord-author-link.entity';
import { apiBaseUrl, normaliseOrigin } from '#domain/utils/api-base-url';
import {
  devAppsAllowed,
  isAppReturnUrl,
  withQueryParams,
} from '#domain/utils/app-return-url';
import { isUuid } from '#domain/utils/is-uuid';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportSwallowed } from '../../infrastructure/observability/report-swallowed';
import {
  InvalidInputError,
  UnavailableError,
} from '#domain/errors/domain-error';

/**
 * The callback path, fixed in code.
 *
 * Discord matches `redirect_uri` against the Developer Portal's registered list
 * **exactly**, so this string has to be identical in three places: the
 * authorize URL, the token exchange, and the portal. Two of the three are
 * derived from this constant; the third is a human pasting it into the portal.
 * It keeps the name it was registered under, from the import's connect flow.
 */
const DISCORD_CALLBACK_PATH = '/v1/discord/connect/callback';

/**
 * How long a member has to finish the Discord consent screen. Long enough to
 * sign in and get through 2FA, short enough that a state left in a closed tab
 * is not a standing capability.
 */
const OAUTH_STATE_TTL_MS = 15 * 60_000;

/**
 * Where a member's link handshake returns (#2878): the Linked apps section of
 * the web personal Settings page that started it, which confirms the parked
 * account from the member's own session. It was `/profile` until #3856, then
 * `?section=discord` until Linked apps took the Discord row (#5407); the web
 * still resolves `discord` to Linked apps, so a handshake minted before the
 * move is spent where it lands.
 */
export const AUTHOR_LINK_RETURN_PATH = '/preferences?section=apps';

/**
 * The phone screens a member's link handshake may return to (#5414): Settings,
 * where Linked apps' Discord row starts it. Today's Settings is `preferences`;
 * the new look's Linked apps is `settings-page` (`?page=linked-apps`, #7555),
 * `x/settings-page` before the flip (#6460), kept for a phone that started
 * a link on the preview's address. So an Android return, which the system
 * hands the app as a link, reopens the page that started it. The phone names its own address
 * (`frapp://preferences`), and the server accepts it only as one of these
 * screens in the app's own scheme, or the staging app's outside production
 * (`isAppReturnUrl`), never an address the request makes up. Never Expo Go:
 * a member can send their authorize link to someone else to approve, and an
 * `exp://` address on a shared network would hand the token to whichever
 * server answers there, run by the member who started it.
 */
export const AUTHOR_LINK_APP_ROUTES = [
  'preferences',
  'settings-page',
  'x/settings-page',
] as const;

/**
 * How long the browser has to confirm what the callback parked.
 *
 * Far shorter than the handshake's 15 minutes, because it covers a redirect the
 * browser follows immediately rather than a human reading a consent screen.
 */
const CONFIRM_TOKEN_TTL_MS = 5 * 60_000;

/**
 * How a link attempt ended, as a closed set of codes.
 *
 * The callback redirects the browser to Settings with one of these on the
 * query string, and Settings owns the sentence for each. Deliberately NOT the
 * error text: `error_description` is a string Discord (or anyone who can aim a
 * browser at the callback) chooses, and a page that renders arbitrary supplied
 * text in its own chrome is a phishing surface even when the framework escapes
 * it. A code cannot say anything we did not write.
 */
export type DiscordLinkCode =
  /** An account is parked; Settings must now confirm it from the member's session. */
  | 'pending'
  /** State missing, malformed, expired, or already spent. */
  | 'expired'
  /** The member pressed Cancel on Discord's consent screen. */
  | 'declined'
  /** Discord came back without a usable authorization code. */
  | 'invalid'
  /** Anything else — logged in full, reported generically. */
  | 'failed';

/** What the callback tells the browser, plus what we log about it. */
export interface DiscordCallbackOutcome {
  code: DiscordLinkCode;
  returnUrl: string;
  /** Operator-facing detail. Never placed on the redirect URL. */
  reason: string;
}

/**
 * The handshake a member proves their own Discord account with (#2878).
 *
 * **Nothing the browser sends is trusted except the opaque `code` and
 * `state`.** The account comes from Discord, read under the token the one-time
 * code buys in a server-to-server call, and the chapter and the member come
 * from a single-use state row rather than from anything on the callback.
 */
@Injectable()
export class DiscordOAuthService {
  private readonly logger = new Logger(DiscordOAuthService.name);
  private readonly apiUrl: string | null;
  private readonly appUrl: string | null;
  /** Whether the staging app may receive a link handshake's return. */
  private readonly allowDevApps: boolean;

  constructor(
    @Inject(DISCORD_OAUTH_STATE_REPOSITORY)
    private readonly states: IDiscordOAuthStateRepository,
    @Inject(DISCORD_OAUTH_CLIENT)
    private readonly oauth: IDiscordOAuthClient,
    config: ConfigService,
  ) {
    const rawApiUrl = config.get<string>('API_URL');
    this.apiUrl = apiBaseUrl(rawApiUrl);
    this.appUrl = normaliseOrigin(config.get<string>('APP_URL'));
    this.allowDevApps = devAppsAllowed(config.get<string>('SUPABASE_URL'));
    if (this.apiUrl !== null && this.apiUrl !== normaliseOrigin(rawApiUrl)) {
      // Harmless now, and said once per boot so the drift stays visible: the
      // documented value is the bare origin (ENV_REFERENCE.md), and a stray
      // `/v1` here is what built staging's `/v1/v1/...` redirect URI.
      this.logger.warn(
        `API_URL ends in /v1; the documented value is the bare origin. The Discord redirect URI is built from ${this.apiUrl}.`,
      );
    }
  }

  /**
   * Whether linking can start here: the Discord application's id and secret
   * are set, and both URLs the redirect is built from are.
   */
  isAvailable(): boolean {
    return (
      this.oauth.isConfigured() && this.apiUrl !== null && this.appUrl !== null
    );
  }

  private redirectUri(): string {
    return `${this.apiUrl as string}${DISCORD_CALLBACK_PATH}`;
  }

  /**
   * Report a callback failure this service turns into a redirect.
   *
   * Alerting on an unexpected failure otherwise rides on the 5xx that
   * `AllExceptionsFilter` reports, so it is coupled to the user seeing an
   * error page. Turning the raw 500 into a redirect is right for the member
   * and, on its own, silently deletes the only signal an operator had: the
   * 5xx rate goes flat and Sentry stays empty while 100% of Discord links
   * fail. So the swallowed failure reports itself, through the same
   * normalizer and fingerprint the filter uses, which keeps a missing table
   * and a statement timeout in separate issues (#2131).
   */
  private reportSwallowedCallback(
    error: unknown,
    sweptUnder: DiscordLinkCode,
  ): void {
    reportSwallowed(
      this.logger,
      'a swallowed Discord callback failure',
      () => ({
        error,
        level: 'error',
        tags: {
          route: 'discord/connect/callback',
          swallowed_as: sweptUnder,
        },
      }),
    );
  }

  /**
   * Start a member's link handshake (#2878): prove which Discord account is
   * theirs, so their imported history can be attached to them.
   *
   * Mints a single-use state only the link confirm can spend. The authorize
   * URL asks for `identify` alone. The chapter and the member come from the
   * authenticated, chapter-scoped request that calls this, never from the
   * browser later.
   *
   * `appReturnUrl` is the phone's Settings address (#5414); without it the
   * handshake returns to the web's Settings → Linked apps. It is checked here,
   * at write time, because the callback has no session, so whatever is stored
   * is where the confirm token goes.
   *
   * Known limit: `frapp://` is a custom scheme, which another app on the
   * phone can also claim. The token can be spent only from the session of the
   * member who started the handshake (`DiscordAuthorLinkService.confirm`), so
   * a caught token is useless to anyone else, but not to that member: one who
   * sends their authorize link to somebody else, and has an app on that
   * person's phone catch the return, could link that person's Discord account
   * to themselves. A verified https return (an App Link / Universal Link)
   * closes it (#5941); until then the web flow, whose token only ever reaches
   * the approving person's own browser, has no such gap.
   */
  async beginAuthorLink(
    chapterId: string,
    userId: string,
    appReturnUrl: string | null = null,
  ): Promise<{ authorize_url: string; expires_at: string }> {
    if (appReturnUrl !== null && !this.isAuthorLinkAppReturn(appReturnUrl)) {
      throw new InvalidInputError(
        'return_url must be the app’s own Settings address.',
      );
    }
    if (!this.isAvailable()) {
      throw new UnavailableError(
        "Linking a Discord account isn't available right now. Try again later.",
      );
    }

    const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS);
    const state = await this.states.createState({
      chapter_id: chapterId,
      purpose: 'author_link',
      created_by: userId,
      return_path: appReturnUrl ?? AUTHOR_LINK_RETURN_PATH,
      expires_at: expiresAt.toISOString(),
    });

    return {
      authorize_url: this.oauth.buildAuthorizeUrl({
        state: state.id,
        redirectUri: this.redirectUri(),
      }),
      expires_at: state.expires_at,
    };
  }

  /**
   * Finish the handshake.
   *
   * Returns where to send the browser rather than throwing, because the caller
   * is a top-level redirect from Discord: a member who denied consent, or whose
   * state expired in a forgotten tab, must land back in Settings with a
   * sentence — not on a JSON error body.
   *
   * The state is spent even when Discord reports a denial, so a cancelled
   * attempt cannot be replayed later with a code obtained some other way.
   */
  async handleCallback(query: {
    code?: string;
    state?: string;
    error?: string;
    error_description?: string;
  }): Promise<DiscordCallbackOutcome> {
    const stateId = typeof query.state === 'string' ? query.state : '';
    let consumed: DiscordOAuthState | null = null;
    if (isUuid(stateId)) {
      try {
        consumed = await this.states.consumeState(stateId, new Date());
      } catch (error) {
        // `failed`, NOT `expired`: the consuming UPDATE never committed, so the
        // state is neither spent nor out of time, and "start again" is the one
        // recovery that cannot work while the store is down. This branch is a
        // function of store health alone and fires identically for every state
        // id, so telling the two apart opens no state-existence oracle.
        //
        // The state id is deliberately NOT in this message (#1260). It is the
        // CSRF token itself, and on this branch it is *live*.
        // caught-failure-exempt: reported by reportSwallowedCallback below
        logThrowable(
          this.logger,
          'error',
          'Could not consume Discord OAuth state',
          error,
        );
        this.reportSwallowedCallback(error, 'failed');
        return {
          code: 'failed',
          returnUrl: this.buildReturnUrl(
            await this.storedReturnPath(stateId),
            'failed',
          ),
          reason: 'The handshake store could not be reached.',
        };
      }
    }

    if (!consumed) {
      // Nothing to consume, but the row may still say where this handshake
      // was going, so a phone gets its answer in the app. Best-effort, and
      // never an oracle: every unconsumable state answers `expired`.
      return {
        code: 'expired',
        returnUrl: this.buildReturnUrl(
          isUuid(stateId) ? await this.storedReturnPath(stateId) : null,
          'expired',
        ),
        reason: 'No live handshake matched the state on the callback.',
      };
    }

    const { id, chapter_id: chapterId, return_path: returnPath } = consumed;
    const finish = (
      code: DiscordLinkCode,
      reason: string,
    ): DiscordCallbackOutcome => ({
      code,
      returnUrl: this.buildReturnUrl(returnPath, code),
      reason,
    });

    if (query.error) {
      // Both values come off the callback's query string, which is public and
      // unauthenticated, so they are attacker-chosen. A record is one line, so
      // an unescaped newline here would let a caller write an extra line of
      // their choosing into the stream an incident investigation reads
      // (#1260). `logSafe` strips control characters and caps length.
      this.logger.log(
        `Discord link declined in chapter ${chapterId}: ${logSafe(query.error)} ${logSafe(query.error_description)}`.trim(),
      );
      // Express's query parser yields an ARRAY for a repeated key, so
      // `?error=a&error=b` arrives as `['a','b']` despite the `string`
      // annotation, and comparing that to a string is silently `false`. First
      // value wins, which is what a single-valued parameter means.
      const errorCode: string = Array.isArray(query.error)
        ? String(query.error[0])
        : query.error;
      return finish(
        errorCode === 'access_denied' ? 'declined' : 'failed',
        `Discord returned error=${query.error}`,
      );
    }

    if (typeof query.code !== 'string' || query.code.length === 0) {
      return finish('invalid', 'Discord sent no authorization code.');
    }

    try {
      const confirmToken = await this.parkAuthorLink(id, query.code);
      if (confirmToken === null) {
        return finish(
          'expired',
          'Link handshake could not be parked; it already carries a pending account.',
        );
      }
      this.logger.log(
        `A member of chapter ${chapterId} has a Discord account awaiting confirmation.`,
      );
      // `pending`: nothing is bound yet. Settings has to present the confirm
      // token from the session of the member who started the handshake, which
      // is the whole control.
      return {
        code: 'pending',
        returnUrl: this.buildReturnUrl(returnPath, 'pending', confirmToken),
        reason: 'Awaiting confirmation.',
      };
    } catch (error) {
      if (
        error instanceof DiscordApiError ||
        error instanceof DiscordNotConfiguredError
      ) {
        this.logger.warn(
          `Discord link failed in chapter ${chapterId}: ${error.message}`,
        );
        return finish('failed', error.message);
      }
      // caught-failure-exempt: reported by reportSwallowedCallback below
      logThrowable(
        this.logger,
        'error',
        `Discord link failed in chapter ${chapterId}`,
        error,
      );
      this.reportSwallowedCallback(error, 'failed');
      return finish('failed', 'Unexpected error.');
    }
  }

  /**
   * Between "valid code" and "account parked" (#2878). Null when the handshake
   * already carries a parked account.
   *
   * Reads which Discord account approved the screen, under that account's own
   * token, and parks it. **Binds nothing**: the callback is an unauthenticated
   * redirect, so the person who approved on Discord need not be the member who
   * started the handshake. A member who sent their authorize URL to somebody
   * else would otherwise get that person's history attached to themselves. The
   * confirm step (`DiscordAuthorLinkService.confirm`) binds only for the
   * member who started it.
   */
  private async parkAuthorLink(
    stateId: string,
    code: string,
  ): Promise<string | null> {
    const token = await this.oauth.exchangeCode({
      code,
      redirectUri: this.redirectUri(),
    });

    try {
      const account = await this.oauth.fetchAuthorizingUser(token.accessToken);
      const confirmToken = randomUUID();
      const parked = await this.states.attachPendingAuthorLink(stateId, {
        discord_user_id: account.id,
        discord_username: account.username,
        scopes: token.scope,
        confirm_token: confirmToken,
        confirm_expires_at: new Date(
          Date.now() + CONFIRM_TOKEN_TTL_MS,
        ).toISOString(),
      });
      return parked ? confirmToken : null;
    } finally {
      // One read, then the token is useless to us. Not stored.
      await this.oauth.revokeToken(token.accessToken).catch(() => undefined);
    }
  }

  /** A member's link handshake returning to the phone's Settings (#5414). */
  private isAuthorLinkAppReturn(url: string): boolean {
    return isAppReturnUrl(url, {
      allowDevApps: this.allowDevApps,
      allowExpoGo: false,
      routes: AUTHOR_LINK_APP_ROUTES,
    });
  }

  /** Where an unconsumed handshake was headed. Best-effort. */
  private storedReturnPath(stateId: string): Promise<string | null> {
    return this.states.findStateReturnPath(stateId).catch(() => null);
  }

  /**
   * Where the browser goes next: the phone's Settings address the handshake
   * was stored with, checked again here against the same closed list, or the
   * web's Linked apps on the CONFIGURED app origin. Nothing stored or sent can
   * name any other place.
   */
  private buildReturnUrl(
    returnPath: string | null,
    code: DiscordLinkCode,
    confirmToken?: string,
  ): string {
    // The confirm token rides the redirect, which is the ONLY place it is ever
    // delivered: to the browser that completed the OAuth. It is safe on a URL
    // for the same reason an OAuth code is: single-use, short-lived, and
    // useless without the session of the member who started the handshake.
    const params = {
      discord: code,
      ...(confirmToken ? { handshake: confirmToken } : {}),
    };
    if (returnPath !== null && this.isAuthorLinkAppReturn(returnPath)) {
      return withQueryParams(returnPath, params);
    }
    const url = new URL(
      AUTHOR_LINK_RETURN_PATH,
      this.appUrl ?? 'http://localhost',
    );
    for (const [name, value] of Object.entries(params)) {
      url.searchParams.set(name, value);
    }
    return url.toString();
  }
}

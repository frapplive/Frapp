import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DISCORD_IDENTIFY_SCOPE,
  DiscordApiError,
  DiscordNotConfiguredError,
  type DiscordAuthorizingUser,
  type DiscordTokenExchangeResult,
  type IDiscordOAuthClient,
} from '#domain/adapters/discord.interface';
import { asRecord, asString } from '#domain/utils/json-guards';
import { logThrowable } from '../observability/log-throwable';

const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/v10/oauth2/token';
const DISCORD_TOKEN_REVOKE_URL =
  'https://discord.com/api/v10/oauth2/token/revoke';
const DISCORD_API_BASE = 'https://discord.com/api/v10';

/** The handshake is interactive; a hung call is worse than a failed one. */
const OAUTH_TIMEOUT_MS = 10_000;

/**
 * Discord's OAuth endpoints, for a member linking their own account.
 *
 * The token endpoint takes the application's client credentials; the account
 * is read with a short-lived user bearer token. Nothing here is stored. The
 * user access token exists for exactly one read, who authorized, and is
 * revoked immediately afterwards.
 */
@Injectable()
export class DiscordOAuthClientService implements IDiscordOAuthClient {
  private readonly logger = new Logger(DiscordOAuthClientService.name);
  private readonly configuredClientId: string | null;
  private readonly clientSecret: string | null;

  constructor(config: ConfigService) {
    this.configuredClientId =
      config.get<string>('DISCORD_CLIENT_ID')?.trim() || null;
    this.clientSecret =
      config.get<string>('DISCORD_CLIENT_SECRET')?.trim() || null;
    if (!this.isConfigured()) {
      this.logger.log(
        'DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are unset; linking a Discord account is disabled.',
      );
    }
  }

  isConfigured(): boolean {
    return this.configuredClientId !== null && this.clientSecret !== null;
  }

  private credentials(): { id: string; secret: string } {
    if (!this.configuredClientId || !this.clientSecret) {
      throw new DiscordNotConfiguredError(
        'The Discord application is not configured in this environment.',
      );
    }
    return { id: this.configuredClientId, secret: this.clientSecret };
  }

  buildAuthorizeUrl(args: { state: string; redirectUri: string }): string {
    const { id } = this.credentials();
    const url = new URL(DISCORD_AUTHORIZE_URL);
    url.searchParams.set('client_id', id);
    url.searchParams.set('scope', DISCORD_IDENTIFY_SCOPE);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', args.redirectUri);
    url.searchParams.set('state', args.state);
    // Shows the account on Discord's screen every time, so a member signed in
    // to the wrong account sees it before approving rather than after.
    url.searchParams.set('prompt', 'consent');
    return url.toString();
  }

  async exchangeCode(args: {
    code: string;
    redirectUri: string;
  }): Promise<DiscordTokenExchangeResult> {
    const { id, secret } = this.credentials();

    const response = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        // HTTP Basic rather than client_secret in the body: both are accepted
        // by Discord, and Basic keeps the secret out of anything that logs a
        // request body.
        authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: args.code,
        redirect_uri: args.redirectUri,
      }),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });

    const body = asRecord(await response.json().catch(() => null));
    if (!response.ok) {
      // Discord's error body names the cause (`invalid_grant` for a reused or
      // expired code, `invalid_client` for bad credentials). Worth surfacing:
      // the two failures need completely different fixes, and the log is
      // where they are told apart.
      throw new DiscordApiError(
        `Discord refused the authorization code: ${asString(body?.error) ?? response.statusText}`,
        response.status,
      );
    }

    const accessToken = asString(body?.access_token);
    if (!accessToken) {
      throw new DiscordApiError('Discord returned no access token.');
    }

    return { accessToken, scope: asString(body?.scope) ?? '' };
  }

  async fetchAuthorizingUser(
    accessToken: string,
  ): Promise<DiscordAuthorizingUser> {
    const body = asRecord(await this.getAsUser('/users/@me', accessToken));
    const id = asString(body?.id);
    if (!id) {
      throw new DiscordApiError('Discord returned no user for this token.');
    }
    return {
      id,
      username: asString(body?.global_name) ?? asString(body?.username),
    };
  }

  async revokeToken(accessToken: string): Promise<void> {
    const { id, secret } = this.credentials();
    try {
      await fetch(DISCORD_TOKEN_REVOKE_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        },
        body: new URLSearchParams({
          token: accessToken,
          token_type_hint: 'access_token',
        }),
        signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
      });
    } catch (error) {
      // Best-effort by design. The token is never stored and expires on its
      // own; failing the link over a failed revoke would turn a hygiene
      // step into an outage.
      logThrowable(
        this.logger,
        'warn',
        `Could not revoke the Discord user token`,
        error,
      );
    }
  }

  private async getAsUser(path: string, accessToken: string): Promise<unknown> {
    const response = await fetch(`${DISCORD_API_BASE}${path}`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new DiscordApiError(
        `Discord refused ${path}: ${response.statusText}`,
        response.status,
      );
    }
    return response.json().catch(() => null);
  }
}

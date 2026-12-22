/**
 * What the API needs from Discord, stated as a port: a member proving which
 * Discord account is theirs (#2878), so the history their chapter imported
 * shows under their name. Nothing here reads a server or a message.
 */

export const DISCORD_OAUTH_CLIENT = 'DISCORD_OAUTH_CLIENT';

/** The only scope a member's link asks for. */
export const DISCORD_IDENTIFY_SCOPE = 'identify';

/** Thrown when Discord is reachable but refuses what we asked for. */
export class DiscordApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'DiscordApiError';
  }
}

/** Thrown when the integration is not configured in this environment. */
export class DiscordNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiscordNotConfiguredError';
  }
}

export interface DiscordTokenExchangeResult {
  accessToken: string;
  scope: string;
}

export interface DiscordAuthorizingUser {
  id: string;
  username: string | null;
}

/** Discord's OAuth, as the member who is linking their account. */
export interface IDiscordOAuthClient {
  /** False when the client id/secret are unset in this environment. */
  isConfigured(): boolean;

  /**
   * The `https://discord.com/oauth2/authorize?...` URL to send the member to.
   * Asks for `identify` alone, so the grant can read the account's id and name
   * and nothing else.
   */
  buildAuthorizeUrl(args: { state: string; redirectUri: string }): string;

  /** Trade the one-time code for a user access token. */
  exchangeCode(args: {
    code: string;
    redirectUri: string;
  }): Promise<DiscordTokenExchangeResult>;

  /** Who authorized, under their own token. */
  fetchAuthorizingUser(accessToken: string): Promise<DiscordAuthorizingUser>;

  /**
   * Best-effort revoke of the user access token once the handshake is done.
   *
   * The token is needed for one read and then never again; it is not stored,
   * so this is belt-and-braces rather than the control. Failures are ignored.
   */
  revokeToken(accessToken: string): Promise<void>;
}

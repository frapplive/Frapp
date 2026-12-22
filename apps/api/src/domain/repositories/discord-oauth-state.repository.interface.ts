import type {
  DiscordOAuthPurpose,
  DiscordOAuthState,
} from '../entities/discord-author-link.entity';

export const DISCORD_OAUTH_STATE_REPOSITORY = 'DISCORD_OAUTH_STATE_REPOSITORY';

export interface PendingDiscordAuthorLinkInput {
  discord_user_id: string;
  discord_username: string | null;
  scopes: string;
  confirm_token: string;
  confirm_expires_at: string;
}

/**
 * Persistence for the handshake a member links their Discord account with.
 *
 * `consumeState` takes no chapter id, and cannot: Discord's callback arrives
 * with no session and no `x-chapter-id`, so the state row is what
 * *establishes* the chapter rather than something checked against it. It is a
 * uuid primary key minted server-side, it is single-use, and it expires.
 */
export interface IDiscordOAuthStateRepository {
  createState(input: {
    chapter_id: string;
    purpose: DiscordOAuthPurpose;
    created_by: string | null;
    return_path: string | null;
    expires_at: string;
  }): Promise<DiscordOAuthState>;

  /**
   * Spend a state, or return null.
   *
   * A conditional UPDATE, not a read followed by a write: `consumed_at is null`
   * has to be part of the statement that sets it, or two callbacks racing the
   * same state both see it unspent. The loser updates zero rows and gets null.
   */
  consumeState(id: string, now: Date): Promise<DiscordOAuthState | null>;

  /**
   * Where a handshake that could not be consumed (expired, spent) was going to
   * return the browser, read without consuming anything. Only for choosing
   * where the "expired" sentence shows: the web's Settings or the phone's.
   * Null when the state does not exist.
   */
  findStateReturnPath(id: string): Promise<string | null>;

  /**
   * Park the Discord account a member's link handshake proved (#2878).
   *
   * Only onto a handshake the callback just spent, and only once. Writes the
   * account into the `pending_discord_*` columns and the confirm token.
   */
  attachPendingAuthorLink(
    stateId: string,
    input: PendingDiscordAuthorLinkInput,
  ): Promise<DiscordOAuthState | null>;

  /**
   * Spend a link handshake's confirm token.
   *
   * Matches only a handshake in `chapterId` that `userId` started. The user
   * predicate is the one that matters: the callback is an unauthenticated
   * redirect, so the browser holding the token may belong to somebody else,
   * and binding their Discord account to the member who started the handshake
   * would put that person's history under the wrong name.
   */
  consumeAuthorLinkConfirmToken(
    token: string,
    chapterId: string,
    userId: string,
    now: Date,
  ): Promise<DiscordOAuthState | null>;

  /** Reap spent and expired handshakes. Returns how many went. */
  deleteExpiredStates(before: Date): Promise<number>;
}

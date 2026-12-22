/**
 * What a Discord handshake is for. Only a member proving which Discord account
 * is theirs is left (#2878); `connect`, an officer installing the import bot,
 * went with the Discord import, and the column's check still allows it.
 */
export type DiscordOAuthPurpose = 'author_link';

/**
 * A pending OAuth handshake.
 *
 * Discord's callback is an unauthenticated top-level browser redirect — no
 * session, no bearer token, no `x-chapter-id` — so the `state` parameter is the
 * only thing that can name the chapter and the member who started it.
 *
 * Consumed with a conditional UPDATE, which is what makes it single-use: the
 * loser of a replay updates zero rows and is refused.
 */
export interface DiscordOAuthState {
  /** The state value itself — a server-minted v4 uuid, never caller-derived. */
  id: string;
  chapter_id: string;
  purpose: DiscordOAuthPurpose;
  created_by: string | null;
  /**
   * Where to send the browser afterwards: the web's Linked apps, or the phone
   * app's own Settings address, checked against a closed list both when it is
   * stored and when it is used (`DiscordOAuthService`).
   */
  return_path: string | null;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;

  // The account the callback read from Discord, parked until the member who
  // started the handshake confirms it from their own session.
  pending_discord_user_id: string | null;
  pending_discord_username: string | null;
  pending_scopes: string | null;

  /**
   * The one-time secret that confirms the parked account.
   *
   * A **second** secret, not the state re-used. The state is known to whoever
   * started the flow. This one is minted after the callback and delivered to
   * exactly one place: the query string of the redirect the browser that
   * completed OAuth follows.
   */
  confirm_token: string | null;
  /** Much shorter than the handshake's — the browser follows the redirect at once. */
  confirm_expires_at: string | null;
  /** Set when confirmed. Non-null means spent; a replayed confirm gets nothing. */
  confirmed_at: string | null;
}

/**
 * A member's own Discord account, linked in one chapter (#2878).
 *
 * The member proved the account with Discord OAuth (`identify`), so no officer
 * ever asserts it. Linking sets `chat_messages.sender_id` to `user_id` on the
 * chapter's imported rows whose `author_external_id` is `discord_user_id`, and
 * unlinking clears it again; both run in `link_discord_author` /
 * `unlink_discord_author`.
 *
 * Unique on `(chapter_id, discord_user_id)` and `(chapter_id, user_id)`, and
 * never global: a link in one chapter says nothing to another.
 */
export interface DiscordAuthorLink {
  id: string;
  chapter_id: string;
  /** Snowflake as text: it exceeds 2^53. */
  discord_user_id: string;
  user_id: string;
  /** What Discord called the account when it was linked. Display only. */
  discord_username: string | null;
  linked_at: string;
}

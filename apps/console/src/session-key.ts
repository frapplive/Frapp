/**
 * The `session_…` id that ties a Claude session to the start that made it.
 * Its own module so the start engine (starts.ts) and the readers of agents
 * (agent-talk.ts, queue.ts, issue-now.ts) share one rule without importing
 * each other.
 */

/** The Claude session id a link carries, as a pattern TypeScript and Postgres both read: `sessionKey` here, and `substring(… from '…')` in SQL. */
export const SESSION_ID = "session_[A-Za-z0-9]+";

/** The `session_…` id a link or id carries, or null when it carries none (Anthropic's `cse_…` ids carry none). */
export const sessionIdIn = (link: string | null) => (link === null ? null : (new RegExp(SESSION_ID).exec(link)?.[0] ?? null));

/**
 * What ties a session's own link to the start that made it: the
 * `session_…` id both carry. A session reports its link at check-in and
 * Anthropic answers a start with one, and the two can differ around the id
 * (a host, a path). A link with no such id is compared whole.
 */
export const sessionKey = (link: string) => sessionIdIn(link) ?? link;

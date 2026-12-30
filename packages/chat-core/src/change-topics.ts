/**
 * The database → client change-ping contract.
 *
 * These strings are one half of a cross-substrate contract. The other half is
 * the `realtime_notify_*` trigger functions and the
 * `realtime_messages_scoped_select` policy, which build the same topics in SQL
 * and authorise them per subscriber. `20260816140000_realtime_carrier_repair.sql`
 * first wrote them and later migrations re-create them, so the SQL half is
 * whatever the newest migration defining each one says.
 *
 * A change on one side that is not mirrored on the other fails **silently in
 * the worst direction**: the channel still joins and still reports `SUBSCRIBED`,
 * it just never receives anything — which is indistinguishable from "nothing has
 * changed yet". That is precisely the failure mode #867 spent two days
 * diagnosing, so `apps/web/lib/realtime/change-topics.spec.ts` pins every string here against the
 * definitions the migrations leave in effect. Treat a failure of that test as
 * "change the SQL too", never as "update the expectation", and change it with a
 * **new** migration: an edit to a shipped one never reaches a database that
 * already applied it, and the pin test, which replays the files, can't tell.
 *
 * Kept deliberately tiny and dependency-free so both the hook and the pin test
 * can import it without pulling in React or the Supabase client.
 *
 * Web and the phone both listen on `notif:<users.id>` (#3929), so both build
 * the topic from this one definition.
 */

/** The `event` name every change ping is sent under (`realtime.send(..., 'change', ...)`). */
export const CHANGE_EVENT = "change";

/**
 * Tables that emit a change ping, mapped to the topic that carries it.
 *
 * The scope id differs per table and mirrors the column each subscription used
 * to filter on before the carrier moved to broadcast:
 *   notifications    → `users.id`   (NOT `supabase_auth_id`)
 *   events           → `chapters.id`
 *   event_attendance → `events.id`
 *   members          → `chapters.id`, on `house:` because its one listener is
 *                      the house of rooms (Cutover 4.4, #6562); the topic
 *                      names what it carries, a changed house, not the table
 */
export const CHANGE_TOPIC_BUILDERS = {
  notifications: (scopeId: string) => `notif:${scopeId}`,
  events: (scopeId: string) => `events:${scopeId}`,
  event_attendance: (scopeId: string) => `attendance:${scopeId}`,
  members: (scopeId: string) => `house:${scopeId}`,
} as const;

export type ChangeTable = keyof typeof CHANGE_TOPIC_BUILDERS;

/** Builds the private broadcast topic carrying `table`'s changes for `scopeId`. */
export function changeTopic(table: ChangeTable, scopeId: string): string {
  return CHANGE_TOPIC_BUILDERS[table](scopeId);
}

/**
 * The member's own chat signals (#5754): `inbox:<users.id>`, private, sent to
 * by `realtime_notify_chat_messages` and `realtime_notify_chat_actions`. Unlike
 * the pings above it carries something, so the database decides who gets each
 * one as the row is written.
 */
export function inboxTopic(userId: string): string {
  return `inbox:${userId}`;
}

/**
 * A chapter's vote on bids: `bid-vote:<chapters.id>`, private, sent to by
 * `rush_bid_vote_signal`. Any member of the chapter may listen, because
 * somebody must hear that a vote opened, so it carries only an empty
 * {@link CHANGE_EVENT}: read again.
 */
export function bidVoteTopic(chapterId: string): string {
  return `bid-vote:${chapterId}`;
}

/**
 * How many have voted, live: `bid-vote-count:<rush_bid_votes.id>`, private,
 * sent to by `rush_bid_vote_signal`. Only people on one of the vote's voter
 * lists and whoever may run votes can join; anyone else is refused. It says
 * how many, never who or how.
 */
export function bidVoteCountTopic(voteId: string): string {
  return `bid-vote-count:${voteId}`;
}

/** Somebody voted for the first time on a name: {@link BidVoteCountSignal}. */
export const BID_VOTE_COUNT_EVENT = "count";

/** How many have voted on a name, in one round of it. */
export interface BidVoteCountSignal {
  name_id: string;
  round: number;
  voted: number;
}

/** A message was written or changed: {@link ChatMessageSignal}. */
export const CHAT_MESSAGE_EVENT = "message";

/** A reaction or vote was added, changed or taken back: {@link ChatActionSignal}. */
export const CHAT_ACTION_EVENT = "action";

/**
 * On the inbox: a request the member was sent or sent has changed, and so has
 * the list it is in (`GET /v1/shared-conversations`). It carries nothing, and
 * the person who asked is never sent one about a request that was declined.
 */
export const CHAT_REQUESTS_EVENT = "requests";

/** What a message signal says of one message. Ids and times, never its text. */
export interface SignalledMessage {
  id: string;
  client_message_id: string | null;
  sender_id: string | null;
  thread_root_id: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  edited_at: string | null;
}

/** One statement's messages in one channel. */
export interface ChatMessageSignal {
  op: "INSERT" | "UPDATE";
  channel_id: string;
  /** `null` when the statement touched too many to name: read again. */
  rows: SignalledMessage[] | null;
}

/** One statement's reactions and votes in one channel. */
export interface ChatActionSignal {
  op: "INSERT" | "UPDATE" | "DELETE";
  channel_id: string;
  /** Whole rows, or for a DELETE only their ids. `null` when too many to send. */
  rows: Array<{ id: string }> | null;
}

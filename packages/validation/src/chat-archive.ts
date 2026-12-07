/**
 * An archived conversation (#348): a group DM everyone else left. Its last
 * member can still open and read it, but nobody can post, reply in a thread,
 * or answer or close a card there (`canAccessChannel` in the API).
 * `spec/behavior/chat/README.md` § Direct Messages.
 *
 * The API throws {@link ARCHIVED_CHANNEL_REFUSAL} for those writes, and both
 * clients read {@link channelTakesCardAnswers} so a card never offers a tap
 * the server refuses (#5388).
 */

/**
 * The API's refusal for a write in an archived conversation the caller can
 * still read: a post, a thread reply, a card's answer or its Close. Its own
 * words rather than the generic "no access", since the member is reading the
 * conversation. Shared so the member copy (`SERVER_MESSAGE_COPY`) keys on the
 * sentence the API throws.
 */
export const ARCHIVED_CHANNEL_REFUSAL =
  "This conversation is archived because everyone else left. You can still read it, but nothing can be posted or answered in it.";

/**
 * Whether a card in this channel takes answers and a Close: a poll's vote, a
 * sign-up claim, a Find a time answer or its Schedule, a form's answers, and
 * the Close on any of them. Never in an archived conversation, where the
 * server refuses each one.
 */
export function channelTakesCardAnswers(channel: {
  archived_at?: string | null;
}): boolean {
  return !channel.archived_at;
}

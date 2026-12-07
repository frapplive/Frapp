/**
 * An archived conversation (#348): a group DM everyone else left. Its last
 * member can still open and read it, but it takes nothing new from anyone
 * (`canAccessChannel` in the API). `spec/behavior/chat/README.md` § Group DMs.
 *
 * The API throws {@link ARCHIVED_CHANNEL_REFUSAL} for a write there, and both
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
  "This conversation is archived because everyone else left. You can still read it, but nothing new can be added.";

/**
 * Whether a card in this channel takes answers and a Close: a poll's vote, a
 * sign-up claim, a Find a time answer, a form's answers, and the Close on any
 * of them. Never in the audit log (system-write only, #3909) or an archived
 * conversation, where the server refuses each one.
 */
export function channelTakesCardAnswers(channel: {
  is_audit_log?: boolean | null;
  archived_at?: string | null;
}): boolean {
  return channel.is_audit_log !== true && !channel.archived_at;
}

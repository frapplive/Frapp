/**
 * How long going in at an invite's door is remembered: a sign-in round trip,
 * not a day. Apple, Google and the email code can all leave the app or the
 * page, and whoever comes back to that invite is in its room. Past this, an
 * abandoned sign-in shows the door again. Each app keeps the mark in its own
 * store (`apps/web/frapp/start/invite/door-mark.ts`,
 * `apps/mobile/lib/onboarding/invite-token.ts`).
 */
export const JOIN_MARK_MS = 30 * 60 * 1000;

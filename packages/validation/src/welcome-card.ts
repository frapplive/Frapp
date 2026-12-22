/**
 * The welcome card: what a new member sees once in the chapter's default
 * channel, right after joining (#5627; Paul's pick 2026-11-19, "welcome
 * card, no tour"). It replaced the first-run tours on web and the phone.
 *
 * The card greets them by first name, lists what's next (the chapter's next
 * two events, dates written out), and offers **Finish your profile**: the
 * photo, the roles they can join and the chat display, which onboarding used
 * to ask up front and now holds here. The same card on web and the phone.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * How long a welcome card waits for its X (#5627). The card is a first
 * week's help, and What's new sits out while it is due, so a member who never
 * closes it isn't kept from What's new for good.
 */
export const WELCOME_CARD_DAYS = 7;

/**
 * The mark both apps keep while the card is due: who, which chapter, and
 * when it was set. Each app stores it in its own storage
 * (`apps/web/lib/onboarding/welcome-due.ts`,
 * `apps/mobile/lib/onboarding/welcome-due.ts`).
 */
export function welcomeDueMark(
  userId: string,
  chapterKey: string,
  now: Date = new Date(),
): string {
  return `${userId}:${chapterKey}:${now.getTime()}`;
}

/** A stored mark that is still due, or `null` (missing, malformed or expired). */
export function readWelcomeDueMark(
  raw: string | null | undefined,
  now: Date = new Date(),
): { userId: string; chapterKey: string } | null {
  if (!raw) return null;
  const [userId, chapterKey, at] = raw.split(":");
  const setAt = Number(at);
  if (!userId || !chapterKey || !at || !Number.isFinite(setAt)) return null;
  if (now.getTime() - setAt > WELCOME_CARD_DAYS * MS_PER_DAY) return null;
  return { userId, chapterKey };
}

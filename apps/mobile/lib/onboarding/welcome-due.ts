import AsyncStorage from "@react-native-async-storage/async-storage";
import { readWelcomeDueMark } from "@repo/validation";

/**
 * The welcome card is due (#5627; Paul's pick 2026-11-19, "welcome card, no
 * tour"): set when a member leaves `/welcome` after joining, read by the chapter's
 * default channel, which shows the card once (`components/onboarding/
 * welcome-card.tsx`), and by What's new, which sits out while it is due so a
 * new member's first minute is the chapter rather than what changed before
 * they came.
 *
 * Kept on the phone, per member and chapter, as the first-run tour's mark was
 * (`frapp.mobile.tour-due` until #5627): it is this phone's first minute in
 * the chapter. Web keeps its own (`apps/web/lib/onboarding/welcome-due.ts`).
 * It lapses after `WELCOME_CARD_DAYS` (`welcomeDueMark` in
 * `@repo/validation`), so What's new isn't held for good.
 */
export const WELCOME_DUE_STORAGE_KEY = "frapp.mobile.welcome-due";

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem" | "removeItem">;

/** Whether a card is due for this member in any chapter (What's new waits). */
export async function isWelcomeDueForMember(
  userId: string,
  storage: Storage = AsyncStorage,
): Promise<boolean> {
  try {
    const mark = readWelcomeDueMark(
      await storage.getItem(WELCOME_DUE_STORAGE_KEY),
    );
    return mark?.userId === userId;
  } catch {
    return false;
  }
}

/*
  Landing a new member in the chapter's default channel, once. `/welcome` ends long
  after the launch window of `lib/chat/last-channel.ts` has closed, so chat
  home's launch jump would leave a new member on the channel list. Chat home
  claims this instead, once per member and chapter in this app process, and
  opens `landingChannelId` when the card is due.
*/
const landed = new Set<string>();

export function resetWelcomeLandingForTests(): void {
  landed.clear();
}

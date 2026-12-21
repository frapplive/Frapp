/**
 * Whether to ask for push, and what the member last said.
 *
 * `spec/behavior/onboarding.md` § The second ask for notifications: onboarding
 * asks on its own step, never as a cold launch-time OS prompt; the OS prompt
 * fires only after the member taps "Turn on notifications"; and a no comes
 * back as a card on Chat, twice at most.
 *
 * The rules that fall out of that, and why this module exists rather than a
 * boolean in a screen:
 *
 * - **The OS prompt is downstream of our ask.** iOS gives an app exactly one
 *   permission dialog ever; spending it on a cold launch is unrecoverable. So
 *   nothing calls `requestPushPermission()` except `acceptPrimer()` below,
 *   which onboarding's step, Chat's card (both through
 *   `answerPushAsk()`) and a tap on s16 Settings' push switch all go through.
 * - **When no prompt can appear, the ask opens the phone's settings**, and says
 *   so on its button, rather than asking an OS that will silently refuse.
 * - **A no has to stick, but not forever.** The step never comes back; Chat's
 *   card asks after `PUSH_REMINDER_DELAY_MS` and one last time
 *   `PUSH_LAST_REMINDER_DELAY_MS` after that is closed (`shouldOfferReminder`).
 *   Then Settings is the only place.
 *
 * The same reasoning already shipped for location in
 * `components/study/location-primer-sheet.tsx` (s10) — this is its push sibling.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking } from "react-native";
import { requestPushPermission } from "@/lib/notifications/push";
import {
  pushIsOn,
  pushTapAsks,
  readPushState,
  type PushState,
} from "./push-state";
import { notifyPushPermissionGranted } from "./push-token-lifecycle";

export const PUSH_PRIMER_STORAGE_KEY = "frapp.mobile.push-primer";
/**
 * The member's last no, as epoch milliseconds: "Not now", a "Don't Allow" in
 * the system's dialog, or the first time the app saw push off after an answer
 * it has no time for (`useStartedWait`).
 */
export const PUSH_LAST_NO_AT_KEY = "frapp.mobile.push-primer.declined-at";
/**
 * Chat's card: when it was first closed, as epoch milliseconds, then `"done"`
 * once it has been closed twice. The card before #8306 asked once and stored
 * `"done"`, which still means never again.
 */
export const PUSH_REMINDER_STORAGE_KEY = "frapp.mobile.push-reminder";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long after a no Chat asks again. Long enough that the member has lived
 * in the chapter for a few days (missed a ping or two, seen what the app is
 * for), short enough that it lands before the first required event most
 * chapters hold in a week.
 */
export const PUSH_REMINDER_DELAY_MS = 3 * DAY_MS;

/** How long after the card is closed it asks one last time. */
export const PUSH_LAST_REMINDER_DELAY_MS = 30 * DAY_MS;

/** `"unasked"` is the absence of a stored decision, not a stored value. */
export type PrimerDecision = "unasked" | "declined" | "accepted";

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem" | "removeItem">;

export function parsePrimerDecision(value: unknown): PrimerDecision {
  return value === "declined" || value === "accepted" ? value : "unasked";
}

export async function readPrimerDecision(
  storage: Storage = AsyncStorage,
): Promise<PrimerDecision> {
  try {
    return parsePrimerDecision(await storage.getItem(PUSH_PRIMER_STORAGE_KEY));
  } catch {
    // Unknown reads as unasked: offering a primer one extra time is a far
    // smaller failure than never offering it at all.
    return "unasked";
  }
}

/**
 * Every surface that shows an ask keeps its own read of the stored answers,
 * and a tab screen stays mounted while the member answers somewhere else
 * (s16 Settings' push switch, say). So each write tells the others, and a
 * reminder still on screen after an answer elsewhere is taken down.
 */
const storedAnswerListeners = new Set<() => void>();

export function onStoredAnswerChange(listener: () => void): () => void {
  storedAnswerListeners.add(listener);
  return () => {
    storedAnswerListeners.delete(listener);
  };
}

function storedAnswerChanged() {
  for (const listener of storedAnswerListeners) listener();
}

export async function recordPrimerDecision(
  decision: Exclude<PrimerDecision, "unasked">,
  storage: Storage = AsyncStorage,
): Promise<void> {
  try {
    await storage.setItem(PUSH_PRIMER_STORAGE_KEY, decision);
  } catch {
    // Cosmetic. The worst case is the primer offering itself again.
  }
  storedAnswerChanged();
}

/**
 * The member accepting the primer: records the decision, then shows the OS
 * prompt. Resolves with whether the OS granted permission, and never rejects:
 * a prompt the OS failed to show counts as not granted.
 *
 * The one place the two steps are paired, so onboarding's step, Chat's card
 * (both through `answerPushAsk()`) and s16 Settings' push switch accept the
 * same way. The record comes first so that a crash
 * mid-prompt still counts as asked; otherwise the ask could come back
 * offering a "Turn on" the OS would now ignore. `onRecorded` runs between the
 * two, which is where the card hides itself. A "Don't Allow" is a no like
 * any other: its time is kept, so Chat can ask again.
 *
 * A grant also asks the push runtime to register the token again
 * (`onPushPermissionGranted`, #2617), because the sign-in register ran before
 * this prompt existed.
 */
export async function acceptPrimer(onRecorded?: () => void): Promise<boolean> {
  await recordPrimerDecision("accepted");
  onRecorded?.();
  const granted = await requestPushPermission().catch(() => false);
  if (granted) {
    await clearLastNo();
    notifyPushPermissionGranted();
  } else {
    await recordLastNo();
    storedAnswerChanged();
  }
  return granted;
}

/** Keeps the time of a no, which Chat's card waits from. Never rejects. */
export async function recordLastNo(
  storage: Storage = AsyncStorage,
  now: number = Date.now(),
): Promise<void> {
  try {
    await storage.setItem(PUSH_LAST_NO_AT_KEY, String(now));
  } catch {
    // The card then waits from the next time the app sees push off.
  }
}

/** Push is on, so an old no is over: a later one starts its own wait. */
export async function clearLastNo(
  storage: Storage = AsyncStorage,
): Promise<void> {
  try {
    await storage.removeItem(PUSH_LAST_NO_AT_KEY);
  } catch {
    // The worst case is the card asking early if push goes off again.
  }
}

/** "Not now": recorded as declined, with its time. */
export async function declinePrimer(
  storage: Storage = AsyncStorage,
  now: number = Date.now(),
): Promise<void> {
  await recordLastNo(storage, now);
  // The decision last, so a listener re-reading both sees the time too.
  await recordPrimerDecision("declined", storage);
}

function parseTime(raw: string | null): number | null {
  const at = raw === null ? NaN : Number(raw);
  return Number.isFinite(at) ? at : null;
}

export async function readLastNoAt(
  storage: Storage = AsyncStorage,
): Promise<number | null> {
  try {
    return parseTime(await storage.getItem(PUSH_LAST_NO_AT_KEY));
  } catch {
    return null;
  }
}

/** Never closed, first closed at this time, or closed for good. */
export type ReminderClosed = null | number | "done";

export async function readReminderClosed(
  storage: Storage = AsyncStorage,
): Promise<ReminderClosed> {
  try {
    const raw = await storage.getItem(PUSH_REMINDER_STORAGE_KEY);
    return raw === "done" ? "done" : parseTime(raw);
  } catch {
    // Unknown reads as done: a card that never shows costs less than one that
    // comes back on every launch.
    return "done";
  }
}

/** What closing the card, or answering it, leaves stored. */
export function closedReminder(
  closed: ReminderClosed,
  now: number,
): number | "done" {
  return closed === null ? now : "done";
}

export async function recordReminderClosed(
  closed: number | "done",
  storage: Storage = AsyncStorage,
): Promise<void> {
  try {
    await storage.setItem(PUSH_REMINDER_STORAGE_KEY, String(closed));
  } catch {
    // Nothing is told: a surface reading the store again would find the card
    // open and draw it back under the member's finger. It stays closed until
    // the app reads the store on its own, and may offer itself again then.
    return;
  }
  storedAnswerChanged();
}

/** What answering the ask did: the OS prompt's answer, or the phone's settings opened. */
export type PushAskOutcome = "allowed" | "denied" | "settings";

/**
 * "Turn on notifications", from any surface that asks (onboarding, Chat's
 * card). It reads the phone's answer again first, as Settings' switch does,
 * because the member may have changed it since the button drew.
 *
 * - Already on: nothing to ask; recorded as accepted.
 * - The OS can still show its dialog: shows it (`acceptPrimer()`).
 * - No dialog can appear (iOS after an earlier "Don't Allow", Android after a
 *   second one, Android 13+ with the app's notifications blocked, or its
 *   channel switched off): opens the phone's settings for this app, the only
 *   place left. The member may back out with push still off, so it counts as
 *   a deferral, like "Not now".
 *
 * `onRecorded` runs once the answer is stored, before the OS dialog or the
 * settings app opens. Never rejects.
 */
export async function answerPushAsk(
  onRecorded?: () => void,
): Promise<PushAskOutcome> {
  const push: PushState | null = await readPushState().catch(() => null);
  if (push && pushIsOn(push)) {
    await clearLastNo();
    await recordPrimerDecision("accepted");
    onRecorded?.();
    return "allowed";
  }
  if (!push || pushTapAsks(push)) {
    const granted = await acceptPrimer(onRecorded).catch(() => false);
    return granted ? "allowed" : "denied";
  }
  await declinePrimer();
  onRecorded?.();
  await Linking.openSettings().catch(() => undefined);
  return "settings";
}

export interface PrimerVisibilityInput {
  /** `isPushAvailable()` — the module loaded and a project id is configured. */
  isAvailable: boolean;
  /** The phone's answer (`readPushState()`). `null` while unread or unreadable. */
  push: PushState | null;
  decision: PrimerDecision;
}

/**
 * Whether onboarding's notifications step has anything to offer.
 *
 * Hidden once push is on (there is nothing left to ask), and once the member
 * has answered it. A no comes back later as Chat's card
 * (`shouldOfferReminder`), never as this step again.
 *
 * Also **hidden when push is unavailable** (#2299): `isPushAvailable()` is
 * false, for any of the causes `spec/ui/mobile/patterns.md` § Push
 * notifications lists. The step's only function is "Turn on", and nothing on
 * s03 can make the build able to push, so a step there could only disable
 * itself and apologise, which is the placeholder App Review Guideline 2.1
 * rejects. `spec/ui/design-system/README.md` §5 rule 4 hides it, like the
 * Ask entry for a member without Ask. Settings (s16) still states the reason on
 * its push row, which is where a member who wonders why goes.
 */
export function shouldOfferPrimer({
  isAvailable,
  push,
  decision,
}: PrimerVisibilityInput): boolean {
  if (decision !== "unasked") return false;
  // Not implied by the permission read below. A build that loads the native
  // module but has no EAS project id can still read permission as not
  // granted, and would offer a "Turn on" that grants permission but can never
  // register a token.
  if (!isAvailable) return false;
  // Available but not yet read — do not flash a step that may be about to
  // resolve to "already on".
  if (push === null) return false;
  // `pushIsOn`, not `granted`: Android 13+ can report the permission granted
  // with the app's notifications blocked, and that phone shows nothing.
  return !pushIsOn(push);
}

export interface ReminderVisibilityInput extends PrimerVisibilityInput {
  lastNoAt: number | null;
  closed: ReminderClosed;
  now: number;
}

/**
 * Whether Chat's card asks again (#8306), while push is off:
 *
 * - **After a no** ("Not now", or "Don't Allow" in the system's dialog), once
 *   `PUSH_REMINDER_DELAY_MS` has passed. An answer with no stored time waits
 *   until one is kept (`useStartedWait`).
 * - **Never asked**: a member who finished onboarding on the web, say. That is
 *   a first ask, so it waits for nothing.
 *
 * Closing or answering it brings it back one last time,
 * `PUSH_LAST_REMINDER_DELAY_MS` later. After that Settings is where push is
 * turned on.
 */
export function shouldOfferReminder({
  isAvailable,
  push,
  decision,
  lastNoAt,
  closed,
  now,
}: ReminderVisibilityInput): boolean {
  if (!isAvailable || push === null || pushIsOn(push)) return false;
  if (closed === "done") return false;
  if (decision !== "unasked") {
    if (lastNoAt === null || now - lastNoAt < PUSH_REMINDER_DELAY_MS) {
      return false;
    }
  }
  return closed === null || now - closed >= PUSH_LAST_REMINDER_DELAY_MS;
}

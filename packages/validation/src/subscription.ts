import type { ChapterBillingStart } from "./chapter-billing";

/**
 * What a chapter gets, and the refusals its writes meet (#8877). There are
 * two kinds of access (Paul, 2026-12-23): everything works, or chat only,
 * where everything outside chat can be read and not changed.
 *
 * The API decides which, with its own clock (`isChatOnly`), and tells the
 * clients (`chat_only` on the chapter), so a phone with a wrong clock can't
 * lock a chapter or unlock one. A client's hold is only so nobody starts work
 * that would be refused: `ChapterGuard` checks every write.
 */

/**
 * The one list of chapter subscription states, in contract order. The API's
 * chapter response DTOs build their `subscription_status` Swagger enum from
 * this array, so the order here is the order in `apps/api/openapi.json`;
 * reordering it changes the published contract.
 */
export const SUBSCRIPTION_STATUSES = [
  "incomplete",
  "active",
  "past_due",
  "canceled",
] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/**
 * Narrows a value off the wire to a `SubscriptionStatus`.
 *
 * The contract types the field, but a deployed client can be older than the
 * API it talks to. An unrecognised value means the server grew a state this
 * client does not model — treat that as "not blocked", so a deploy skew never
 * locks a chapter out of its own UI.
 */
export function isSubscriptionStatus(
  value: unknown,
): value is SubscriptionStatus {
  return (
    typeof value === "string" &&
    (SUBSCRIPTION_STATUSES as readonly string[]).includes(value)
  );
}

export type SubscriptionBlockCode =
  | "chapter.subscription.canceled"
  | "chapter.subscription.write_locked"
  | "chapter.subscription.required";

/** The part of a chapter that says what it gets. */
export type ChapterPlanState = {
  subscription_status: SubscriptionStatus;
  past_due_since?: string | null;
  billing_start?: ChapterBillingStart | null;
  first_charge_pending?: boolean | null;
  /** When the summer off it took begins or began. */
  summer_off_from?: string | null;
};

/** How long everything keeps working after a charge fails (Paul, 2026-12-23). */
export const SUBSCRIPTION_GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * When everything stops working for a chapter that owes, or null when it owes
 * nothing or the date isn't known. A declined card gets three days, and so
 * does a founding chapter whose free time ends with no card. A later chapter
 * had 30 days with the end in sight, so it gets none.
 */
export function worksUntil(chapter: ChapterPlanState): Date | null {
  if (chapter.subscription_status !== "past_due") return null;
  const since = Date.parse(chapter.past_due_since ?? "");
  if (Number.isNaN(since)) return null;
  const firstDaysOver =
    chapter.billing_start === "new" && chapter.first_charge_pending === true;
  return new Date(since + (firstDaysOver ? 0 : SUBSCRIPTION_GRACE_PERIOD_MS));
}

/**
 * When a summer off that begins at `from` is over: August 1 of that year, at
 * the hour Stripe charges, 6 in the morning in New York.
 */
export function summerOffEnds(from: string | Date): Date {
  return new Date(Date.UTC(new Date(from).getUTCFullYear(), 7, 1, 10));
}

/** Whether the chapter is on its summer off now: nothing to pay, chat only. */
export function isSummerOff(
  chapter: Pick<ChapterPlanState, "summer_off_from">,
  now: number = Date.now(),
): boolean {
  const from = Date.parse(chapter.summer_off_from ?? "");
  return (
    !Number.isNaN(from) &&
    now >= from &&
    now < summerOffEnds(new Date(from)).getTime()
  );
}

/**
 * Whether the chapter is chat only now. One that owes with no known date
 * keeps everything, so a missing date never locks a chapter out.
 */
export function isChatOnly(
  chapter: ChapterPlanState,
  now: number = Date.now(),
): boolean {
  if (chapter.subscription_status === "active") {
    return isSummerOff(chapter, now);
  }
  if (chapter.subscription_status !== "past_due") return true;
  const until = worksUntil(chapter);
  return until !== null && now >= until.getTime();
}

/** The hover word on a control a chat only chapter can't use. */
export const CHAT_ONLY_HOLD_WORD = "Read only";

/** A write `ChapterGuard` refused because the chapter is chat only. */
export type SubscriptionRefusal = {
  code: SubscriptionBlockCode;
  /** The API's own words. No client shows them. */
  reason: string;
};

const CANCELED_REFUSAL: SubscriptionRefusal = {
  code: "chapter.subscription.canceled",
  reason: "Chapter subscription is canceled; this chapter is read-only.",
};

/**
 * Every refusal `ChapterGuard` can throw for a chat only chapter, by its
 * status; one on its summer off is `active` and gets the canceled one, which
 * installed builds know. Installed builds match these sentences byte for byte
 * ({@link subscriptionRefusalFromServerMessage}), so they stay as they are.
 */
export const SUBSCRIPTION_REFUSALS: Readonly<
  Record<SubscriptionStatus, SubscriptionRefusal>
> = {
  active: CANCELED_REFUSAL,
  canceled: CANCELED_REFUSAL,
  past_due: {
    code: "chapter.subscription.write_locked",
    reason:
      "Chapter subscription is past due; write actions are blocked until payment is resolved.",
  },
  incomplete: {
    code: "chapter.subscription.required",
    reason:
      "Chapter subscription is not active; complete checkout to use this feature.",
  },
};

/**
 * Recognise a subscription refusal from the server's `message` string.
 *
 * A bare 403 is not a substitute: the same routes answer 403 for a missing
 * permission and for the `chapter.context.*` family, which pass on their own
 * and must keep their retry. The match is exact, never a prefix, because
 * `BillingService` throws a 400 that also opens with "Chapter subscription …".
 * Reading the code first is #2995.
 */
export function subscriptionRefusalFromServerMessage(
  message: string | null | undefined,
): SubscriptionRefusal | null {
  if (typeof message !== "string" || message.length === 0) return null;
  return (
    Object.values(SUBSCRIPTION_REFUSALS).find((r) => r.reason === message) ??
    null
  );
}

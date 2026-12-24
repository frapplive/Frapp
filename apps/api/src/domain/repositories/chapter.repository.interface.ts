import type { CouncilType } from '@repo/validation';
import type { SubscriptionTerms } from '../adapters/billing.interface';
import { Chapter, SubscriptionStatus } from '../entities/chapter.entity';

export const CHAPTER_REPOSITORY = 'CHAPTER_REPOSITORY';

/**
 * Sparse patch for `apply_subscription_webhook`. Absent keys are left
 * untouched; `null` clears a nullable column. `last_stripe_webhook_at` is
 * not in the patch — the RPC stamps it from the event timestamp on a win.
 *
 * `activate_if` is the `invoice.paid` contract: set `subscription_status` to
 * `active` (and clear `past_due_since`) only when the row is still one of
 * those statuses at UPDATE time. A patch that decided `{active}` against a
 * stale `past_due` snapshot therefore cannot un-cancel a row that moved on.
 */
export type SubscriptionWebhookPatch = {
  subscription_status?: SubscriptionStatus;
  past_due_since?: string | null;
  subscription_id?: string | null;
  stripe_customer_id?: string | null;
  activate_if?: Array<'past_due' | 'incomplete'>;
} & Partial<SubscriptionTerms>;

/**
 * Row returned by a winning `apply_subscription_webhook` call (#1979).
 * `previous_subscription_status` is the pre-UPDATE value the RPC locked;
 * optional on test doubles that do not exercise the notify gate.
 */
export type AppliedSubscriptionWebhook = Chapter & {
  previous_subscription_status?: SubscriptionStatus;
};

/** A chapter's birthday post channel, and whether it may still write (#4959). */
export interface ChapterBirthdayChannel {
  id: string;
  birthday_channel_id: string;
}

/** A chapter as the weekly recap push reads it (#4985). */
export interface ChapterRecapPushTarget {
  id: string;
  name: string;
  enabled_modules: Record<string, boolean> | null;
}

export interface IChapterRepository {
  findById(id: string): Promise<Chapter | null>;
  /**
   * The council of `councilType` at a school, if one exists (#5933): one of a
   * type per school, `other` aside (`chapters_one_council_per_type`).
   */
  findCouncilBySchoolAndType(
    schoolId: string,
    councilType: CouncilType,
  ): Promise<{ id: string } | null>;
  /**
   * Batch PK lookup. Empty `ids` returns `[]` without querying. Result order
   * is not the request order — callers that need membership order map by id
   * (`ChapterService.listForUser`).
   */
  findByIds(ids: string[]): Promise<Chapter[]>;
  /**
   * The chapters and councils `userId` started since `since`, oldest first:
   * for the daily ceiling on starting them (`daily-send-limits.ts`), and for
   * knowing a founder's second try at the same chapter (#8873). The starter
   * is `legal_accepted_by`: onboarding stamps it with the account that
   * submitted the wizard, and nothing else writes it.
   */
  findStartedByUserSince(userId: string, since: Date): Promise<Chapter[]>;
  /**
   * The real chapter that links a directory row, or null. At most one does
   * (`chapters_directory_id_unique`); a synthetic one (#7640) never counts.
   */
  findByDirectoryId(directoryId: string): Promise<Chapter | null>;
  /**
   * Every chapter that picked a birthday post channel (#4959), with that
   * channel and its billing state: the birthday sweep's work list, across
   * chapters by design, read in pages so none is cut off at PostgREST's row
   * cap.
   */
  findWithBirthdayChannel(): Promise<ChapterBirthdayChannel[]>;
  /**
   * Every chapter that isn't canceled, with its name and module switches: the
   * weekly recap push's work list (#4985), across chapters by design, read in
   * pages so none is cut off at PostgREST's row cap.
   */
  findForRecapPush(): Promise<ChapterRecapPushTarget[]>;
  /**
   * Whether the chapter has opted out of product analytics
   * (`chapters.analytics_opt_out`). Reads that one column, because analytics
   * asks on every event. A chapter with no row reads as not opted out.
   */
  isAnalyticsOptedOut(id: string): Promise<boolean>;
  findBySubscriptionId(subscriptionId: string): Promise<Chapter | null>;
  /**
   * Resolve a chapter by its Stripe customer. `chapters.stripe_customer_id` is
   * `unique`, and it is written by `createCheckoutSession` *before* the Stripe
   * session exists — so it is populated exactly when `subscription_id` is not
   * yet (#1738).
   */
  findByCustomerId(customerId: string): Promise<Chapter | null>;
  /**
   * Compare-and-set the Stripe subscription this chapter bills against.
   *
   * Writes `subscription_id` only while the stored value is still
   * `expectedSubscriptionId`, and never over a live one: a chapter that
   * stores an id must not be `active` or `past_due`. With no id stored there
   * is nothing to take, and a chapter that just started is `active` with none
   * (#8877). Two concurrent writers therefore cannot both claim the row: the
   * loser updates zero rows and gets `null`. The caller reloads by the
   * incoming id and continues only when that id owns the chapter. `terms` land
   * in the same write.
   */
  claimSubscriptionId(
    chapterId: string,
    subscriptionId: string,
    expectedSubscriptionId: string | null,
    terms?: Partial<SubscriptionTerms>,
  ): Promise<Chapter | null>;
  /**
   * Every chapter that starts with a Stripe subscription and has none yet
   * (#8877). Across chapters on purpose: it feeds the sweep that opens them.
   */
  findAwaitingSubscription(): Promise<Chapter[]>;
  /**
   * Every chapter that pays, will or did (#8877), across chapters on purpose:
   * the daily check against Stripe and the billing reminders read it.
   */
  findBilled(): Promise<Chapter[]>;
  /**
   * Points a chapter at the subscription Frapp opened in place of `replaced`,
   * whatever its status. Null when it holds another by now.
   */
  replaceSubscriptionId(
    chapterId: string,
    subscriptionId: string,
    replaced: string,
  ): Promise<Chapter | null>;
  /**
   * Compare-and-set a subscription webhook onto the chapter (#731 / #1979).
   *
   * Updates only while `last_stripe_webhook_at` is null or `<= eventAt`.
   * Concurrent deliveries that both passed the in-memory stale check therefore
   * cannot both write: the loser updates zero rows and gets `null`. Same-second
   * events are allowed through (Stripe `event.created` is whole seconds).
   *
   * A win returns the committed row plus the `subscription_status` that was
   * live when the UPDATE locked it. The card-failed notice uses that pair
   * (old ≠ new), not the handler's pre-CAS snapshot.
   */
  applySubscriptionWebhook(
    chapterId: string,
    eventAt: string,
    patch: SubscriptionWebhookPatch,
  ): Promise<AppliedSubscriptionWebhook | null>;
  create(data: Partial<Chapter>): Promise<Chapter>;
  /**
   * Whether anybody ever got into a chapter or council (#8873): it has a
   * member, a chat message, or an activation milestone, the first of which is
   * recorded as its founder gets in. A setup that stopped partway has none.
   */
  wasUsed(id: string): Promise<boolean>;
  /**
   * Deletes a chapter or council nobody ever got into, and through the
   * cascade everything keyed to it, and gives its address back: what a setup
   * that failed partway leaves (#5933, #8873). It refuses, answering false,
   * one that {@link wasUsed}, so no chapter anyone used can go this way.
   */
  deleteUnopened(id: string): Promise<boolean>;
  update(id: string, data: Partial<Chapter>): Promise<Chapter>;
  /**
   * Compare-and-set a derived theme palette onto the chapter: the write lands
   * only while `branding.colors.accent` is still `seedAccent`, the accent the
   * palette was derived from (`undefined` means the chapter had none). Returns
   * whether it landed; `false` is a lost race with a newer accent save, not an
   * error. Same guard as the stale-palette sweep's
   * `SupabaseScheduledJobsRepository.writeRecomputedPalette`.
   */
  updatePaletteIfSeedUnchanged(
    chapterId: string,
    palette: Partial<Chapter>,
    seedAccent: string | undefined,
  ): Promise<boolean>;
}

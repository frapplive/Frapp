import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  billingPlanOf,
  broughtByPath,
  FREE_MONTHS_EACH,
  type PlanCreditReason,
} from '@repo/validation';
import {
  BILLING_PROVIDER,
  isEndedSubscription,
  SUBSCRIPTION_NOTES,
  subscriptionTerms,
  type IBillingProvider,
  type SubscriptionWebhookObject,
} from '#domain/adapters/billing.interface';
import type { Chapter } from '#domain/entities/chapter.entity';
import { ServerError } from '#domain/errors/domain-error';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  PLAN_CREDIT_REPOSITORY,
  type IPlanCreditRepository,
  type PlanCredit,
} from '#domain/repositories/plan-credit.repository.interface';
import {
  TENANT_SLUG_REPOSITORY,
  type ITenantSlugRepository,
} from '#domain/repositories/tenant-slug.repository.interface';
import { addMonths, lastBillingDay } from '#domain/utils/billing-day';
import { freeMonthsRule } from '../../config/free-months-config';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import { BillingReminderService } from './billing-reminder.service';
import { BillingService, stripeNow } from './billing.service';

/** Stripe takes a date up to two years from today. */
const STRIPE_LIMIT_MS = 729 * 24 * 60 * 60_000;

/** How long after its months land a chapter is still told. */
const TELL_FOR_MS = 7 * 24 * 60 * 60_000;

export interface FreeMonths {
  /** The link this chapter shares. */
  link: string | null;
  brought: {
    chapter_id: string;
    name: string;
    up_and_running: boolean;
  }[];
  credits: {
    id: string;
    reason: PlanCreditReason;
    /** The other chapter and its name, while it exists. */
    other_chapter_id: string | null;
    chapter: string | null;
    months: number;
  }[];
}

/**
 * Free months for bringing a chapter in (#8877). The database settles who
 * earned them. Here each one moves the date of the chapter's Stripe
 * subscription, once, and both chapters are told.
 */
@Injectable()
export class FreeMonthsService {
  private readonly logger = new Logger(FreeMonthsService.name);
  private readonly origin: string;

  constructor(
    @Inject(BILLING_PROVIDER) private readonly provider: IBillingProvider,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapters: IChapterRepository,
    @Inject(PLAN_CREDIT_REPOSITORY)
    private readonly credits: IPlanCreditRepository,
    @Inject(TENANT_SLUG_REPOSITORY)
    private readonly slugs: ITenantSlugRepository,
    private readonly billing: BillingService,
    private readonly reminders: BillingReminderService,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.origin = resolveAppOrigin(config);
  }

  async list(chapterId: string): Promise<FreeMonths> {
    const [chapter, [slug], referrals, credits] = await Promise.all([
      this.chapters.findById(chapterId),
      this.slugs.findCurrentByChapterIds([chapterId]),
      this.credits.findReferralsFrom(chapterId),
      this.credits.findByChapter(chapterId),
    ]);
    const others = [
      ...referrals.map((referral) => referral.new_chapter_id),
      ...credits.flatMap((credit) => credit.other_chapter_id ?? []),
    ];
    const names = new Map(
      others.length === 0
        ? []
        : (await this.chapters.findByIds([...new Set(others)])).map(
            (chapter) => [chapter.id, chapter.name] as const,
          ),
    );
    // A chapter that never pays has no months to earn.
    const earns = chapter?.billing_start && chapter.billing_start !== 'on_us';
    return {
      link: earns && slug ? `${this.origin}${broughtByPath(slug.slug)}` : null,
      brought: referrals.flatMap(({ new_chapter_id, earned_at }) => {
        const name = names.get(new_chapter_id);
        if (!name) return [];
        return {
          chapter_id: new_chapter_id,
          name,
          up_and_running: earned_at !== null,
        };
      }),
      credits: credits.map((credit) => ({
        id: credit.id,
        reason: credit.reason,
        other_chapter_id: credit.other_chapter_id,
        chapter: names.get(credit.other_chapter_id ?? '') ?? null,
        months: credit.months,
      })),
    };
  }

  /** Settles who earned, moves Stripe's dates, and tells the chapters. */
  async sweep(now = new Date()): Promise<{ given: number; failed: number }> {
    const rule = freeMonthsRule();
    if (rule) await this.credits.settleReferrals(rule, FREE_MONTHS_EACH);

    let given = 0;
    let failed = 0;
    // One a chapter each time, oldest first: the next starts from Stripe's
    // new date, so it waits for the next sweep.
    const seen = new Set<string>();
    for (const credit of await this.credits.findUnapplied()) {
      if (seen.has(credit.chapter_id)) continue;
      seen.add(credit.chapter_id);
      let held = false;
      try {
        held = await this.credits.claim(credit.id);
        if (!held) continue;
        if (await this.give(credit, now)) given += 1;
      } catch (error) {
        failed += 1;
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'free-months-give',
          message: `Chapter ${credit.chapter_id}'s free months ${credit.id} did not reach Stripe; the next sweep tries again`,
          error,
        });
        if (held) {
          await this.quietly(() => this.credits.release(credit.id), credit);
        }
      }
    }

    const since = new Date(now.getTime() - TELL_FOR_MS);
    for (const credit of await this.credits.findUntold(since)) {
      await this.tell(credit);
    }
    return { given, failed };
  }

  /** False when it waits, because Stripe takes no date that far out yet. */
  private async give(credit: PlanCredit, now: Date): Promise<boolean> {
    const stored = await this.chapters.findById(credit.chapter_id);
    const chapter = stored && (await this.billing.startSubscription(stored));
    if (!chapter?.subscription_id) {
      throw new ServerError('the chapter has no subscription to move');
    }
    const live = await this.provider.getSubscription(chapter.subscription_id);
    if (!live) {
      throw new ServerError(
        `Stripe has no subscription ${chapter.subscription_id}`,
      );
    }
    const after = await this.moveDate(chapter, live, credit, now);
    if (!after) {
      await this.credits.release(credit.id);
      return false;
    }
    const replaced = after.metadata?.[SUBSCRIPTION_NOTES.replaces];
    if (replaced) await this.provider.retireSubscription(replaced);
    await this.credits.markApplied(
      credit.id,
      lastBillingDay(subscriptionTerms(after).current_period_end),
    );
    await this.analytics.trackForChapter('free-months-given', chapter.id, {
      reason: credit.reason,
      months: credit.months,
      restarted: Boolean(replaced),
    });
    return true;
  }

  /**
   * One that is active has its date moved. Stripe moves none on a plan that is
   * paused, unpaid or over, so a chapter that is chat only gets a new
   * subscription from today, and everything back. One that had canceled is
   * never charged for it: that one ends on its date.
   */
  private async moveDate(
    chapter: Chapter,
    live: SubscriptionWebhookObject,
    credit: PlanCredit,
    now: Date,
  ): Promise<SubscriptionWebhookObject | null> {
    // An earlier try got this far and stopped before it was marked.
    const done = live.metadata?.[SUBSCRIPTION_NOTES.lastCredit] === credit.id;
    const terms = subscriptionTerms(live);
    if (done || live.status === 'active' || live.status === 'trialing') {
      if (!terms.current_period_end) {
        throw new ServerError(`Subscription ${live.id} says no date`);
      }
      const until = addMonths(
        new Date(terms.current_period_end),
        credit.months,
      );
      if (!done && until.getTime() - now.getTime() > STRIPE_LIMIT_MS) {
        return null;
      }
      // A try that stopped after opening a new subscription, before the
      // chapter's own came back to life: that one is spare, and would charge
      // the card a second time on its date.
      const spare =
        !done && chapter.stripe_customer_id
          ? await this.provider.findRestarted(
              chapter.stripe_customer_id,
              credit.id,
            )
          : null;
      if (spare) await this.provider.retireSubscription(spare);
      const readAt = stripeNow();
      const after = done
        ? live
        : await this.provider.addFreeMonths(live, {
            creditId: credit.id,
            until,
          });
      await this.billing.storeSubscription(chapter, after, readAt);
      return after;
    }

    if (!chapter.stripe_customer_id) {
      throw new ServerError('the chapter has no Stripe customer');
    }
    const after = await this.provider.restartSubscription({
      chapterId: chapter.id,
      customerId: chapter.stripe_customer_id,
      plan: billingPlanOf(chapter),
      interval: terms.billing_interval ?? 'month',
      creditId: credit.id,
      until: addMonths(now, credit.months),
      endsThen:
        isEndedSubscription(live.status) || terms.subscription_ends_at !== null,
      replaces: live.id,
    });
    const readAt = stripeNow();
    const moved = await this.chapters.replaceSubscriptionId(
      chapter.id,
      after.id,
      live.id,
    );
    if (!moved) {
      throw new ServerError('the chapter changed its subscription meanwhile');
    }
    await this.billing.storeSubscription(moved, after, readAt);
    return after;
  }

  private async tell(credit: PlanCredit): Promise<void> {
    if (!(await this.credits.claimTelling(credit.id))) return;
    try {
      const other = credit.other_chapter_id
        ? await this.chapters.findById(credit.other_chapter_id)
        : null;
      const title = `You got ${credit.months} free months`;
      await this.reminders.pushOfficers(credit.chapter_id, {
        title,
        body: !other
          ? 'See them in Plan and billing.'
          : credit.reason === 'brought'
            ? `${other.name} is up and running.`
            : `${other.name} brought you in.`,
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'free-months-tell',
        message: `Chapter ${credit.chapter_id} was not told about its free months ${credit.id}; the next sweep tries again`,
        error,
      });
      await this.quietly(() => this.credits.releaseTelling(credit.id), credit);
    }
  }

  private async quietly(
    giveBack: () => Promise<void>,
    credit: PlanCredit,
  ): Promise<void> {
    try {
      await giveBack();
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'free-months-release',
        message: `Free months ${credit.id} stay held after a failed try`,
        error,
      });
    }
  }
}

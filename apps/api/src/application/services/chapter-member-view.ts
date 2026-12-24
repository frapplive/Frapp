import {
  isChatOnly,
  isSummerOff,
  summerOffEnds,
  worksUntil,
} from '@repo/validation';
import { Chapter } from '#domain/entities/chapter.entity';
import { billingDay, dayOf, lastBillingDay } from '#domain/utils/billing-day';

/**
 * The `chapters` columns any member of that chapter may read (#930).
 *
 * `GET /v1/chapters/current` and `GET /v1/chapters` both used to ship the whole
 * row, because `SupabaseChapterRepository.findById` is `select('*')` and the
 * service spread the result. That put `stripe_customer_id`, `subscription_id`
 * and the legal-acceptance columns in front of every member holding
 * `members:view` — which is everyone.
 *
 * ## Why an allowlist, and why it is iterated rather than deleted from
 *
 * `toChapterMemberView` builds its result by walking *this* array, so a column
 * added to `chapters` later is absent from the payload until someone adds it
 * here on purpose. The obvious alternative — spread the row and `delete` the
 * sensitive keys — fails open: the next migration to add a private column
 * exposes it by default, and nothing fails to tell you. That default-deny
 * property is acceptance criterion #4 on the issue, not a stylistic
 * preference.
 *
 * ## What it adds
 *
 * `chat_only` and the day it began (#8877): whether the chapter pays decides
 * what every member can do, so it is worked out here, on the server's clock.
 * `past_due_since` stays for installed builds, which work it out themselves
 * and fail open without it.
 *
 * ## Where the excluded columns are still available
 *
 * - `stripe_customer_id` / `subscription_id` — `GET /v1/billing/status`, which
 *   requires `billing:view` (`BillingController`). The web billing page already
 *   reads them from there.
 * - `org_archetype`, `enabled_modules`, `vocabulary`, `branding`,
 *   `theme_palette`, `beta_config` — also served by `GET /chapters/:id/config`
 *   (`useOrgConfig`). The first five stay here because the dashboard shell,
 *   `ChapterLockup` and the mobile branding hook read them off this payload
 *   directly; `beta_config` is internal rollout state with no reader on it.
 * - `legal_accepted_at` / `legal_policy_version` / `legal_accepted_by`,
 *   `last_stripe_webhook_at`, `directory_id`, `theme_palette_engine_version`
 *   — no client reads them at all. (The last is server bookkeeping for the
 *   stale-palette sweep, #1165.)
 */
export const CHAPTER_MEMBER_VIEW_FIELDS = [
  'id',
  'name',
  'university',
  // Read by installed builds; see the docblock above.
  'subscription_status',
  'past_due_since',
  'accent_color',
  'logo_path',
  'donation_url',
  'created_at',
  'updated_at',
  // Chunk 02 customization columns the member-facing shell renders from.
  'org_archetype',
  // Which shell to draw (#5933): a council's reads `kind` and its type.
  'kind',
  'council_type',
  'recruitment_model',
  'enabled_modules',
  'vocabulary',
  'branding',
  'theme_palette',
  'analytics_opt_out',
  // #8231: clients hide the nickname box on Profile while it's off.
  'nicknames_enabled',
  // #349: every member must be able to see the orphan-president claim
  // prompt, since the eligible claimant is by definition NOT the president
  // (and often not a `roles:manage` holder either) — see
  // `PresidencyClaimBanner` in `roles-page.tsx`, which renders outside the
  // `roles:manage` gate for exactly this reason.
  'needs_president',
] as const satisfies readonly (keyof Chapter)[];

export type ChapterMemberViewField =
  (typeof CHAPTER_MEMBER_VIEW_FIELDS)[number];

/** A `Chapter` narrowed to the columns a chapter member may read. */
export type ChapterMemberView = Pick<Chapter, ChapterMemberViewField> &
  ChatOnlyView;

/** Whether everything but chat is read only, and since which day. */
export type ChatOnlyView = {
  chat_only: boolean;
  /** `YYYY-MM-DD`; null while everything works, or when nobody knows. */
  chat_only_since: string | null;
  /** The day it is all back, `YYYY-MM-DD`, for a chapter on its summer off. */
  chat_only_until: string | null;
};

/**
 * The last day everything worked for a chapter that owes: the day its three
 * more ran out, or its last whole one when it had none.
 */
function lastPastDueDay(chapter: Chapter): string | null {
  const until = worksUntil(chapter);
  if (!until) return null;
  const hadMore = until.getTime() > Date.parse(chapter.past_due_since ?? '');
  return (hadMore ? billingDay : lastBillingDay)(until.toISOString());
}

export function chatOnlyView(
  chapter: Chapter,
  now: Date = new Date(),
): ChatOnlyView {
  if (!isChatOnly(chapter, now.getTime())) {
    return { chat_only: false, chat_only_since: null, chat_only_until: null };
  }
  if (
    chapter.subscription_status === 'active' &&
    chapter.summer_off_from &&
    isSummerOff(chapter, now.getTime())
  ) {
    return {
      chat_only: true,
      chat_only_since: lastBillingDay(chapter.summer_off_from),
      // One that was canceled meanwhile isn't coming back.
      chat_only_until: chapter.subscription_ends_at
        ? null
        : dayOf(summerOffEnds(chapter.summer_off_from)),
    };
  }
  return {
    chat_only: true,
    chat_only_until: null,
    chat_only_since:
      chapter.subscription_status === 'canceled'
        ? lastBillingDay(chapter.subscription_ends_at)
        : lastPastDueDay(chapter),
  };
}

/**
 * Project a full chapter row onto the member-safe view.
 *
 * Absent optional keys stay absent rather than becoming `undefined`: several
 * narrower repository projections (e.g. `ChapterGuard`'s) select only a few
 * columns, and materialising `vocabulary: undefined` on those would change
 * `'vocabulary' in chapter` for downstream readers.
 */
export function toChapterMemberView(chapter: Chapter): ChapterMemberView {
  const view: Partial<Record<ChapterMemberViewField, unknown>> = {};
  for (const field of CHAPTER_MEMBER_VIEW_FIELDS) {
    if (field in chapter) {
      view[field] = chapter[field];
    }
  }
  return { ...view, ...chatOnlyView(chapter) } as ChapterMemberView;
}

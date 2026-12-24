import type {
  BillingInterval,
  ChapterBillingStart,
  CouncilType,
  RecruitmentModel,
  SubscriptionStatus,
  TenantKind,
} from '@repo/validation';

/** `@repo/validation`'s, the one declaration the clients read too. */
export type { SubscriptionStatus };

export interface Chapter {
  id: string;
  name: string;
  university: string;
  /**
   * The tenant kind (20261123194106): a chapter or a council, both
   * rows of this table. `not null default 'chapter'`. Optional here only
   * because the narrower projections don't select it. Never derived from
   * `org_archetype`.
   */
  kind?: TenantKind;
  /**
   * A council's own fields (#5933, `school-layer.md` § 2.3), all null on a
   * chapter: `chapters_council_fields_kind` holds them to the kind.
   */
  council_type?: CouncilType | null;
  council_school_id?: string | null;
  council_verified_at?: string | null;
  recruitment_model?: RecruitmentModel | null;
  stripe_customer_id: string | null;
  subscription_status: SubscriptionStatus;
  subscription_id: string | null;
  // Timestamp the chapter entered `past_due` (null otherwise). Drives the
  // 3-day grace window in ChapterGuard (FRA-109, spec/behavior/billing.md).
  past_due_since: string | null;
  // High-water mark: the Stripe `event.created` of the most recently applied
  // subscription webhook (null until the first one lands). Enforces
  // timestamp-aware ordering so a stale/retried event can't overwrite a newer
  // subscription status (FRA-242, spec/behavior/billing.md).
  last_stripe_webhook_at: string | null;
  /**
   * The terms the chapter started on, its number among the first 25, and
   * when its subscription next renews or ends. The database writes all three
   * on insert (`chapters_start_billing`, #8877); the date is Stripe's, and
   * this is the copy. Optional for the narrower projections.
   */
  billing_start?: ChapterBillingStart;
  founding_number?: number | null;
  /**
   * What the Stripe subscription says about money and dates (#8877), as a
   * copy. The database fills in the first `current_period_end`.
   */
  current_period_end?: string | null;
  billing_interval?: BillingInterval | null;
  subscription_ends_at?: string | null;
  card_on_file?: boolean;
  first_charge_pending?: boolean;
  /** When the summer off it took begins or began; it runs to August 1. */
  summer_off_from?: string | null;
  /** The next charge is the half price one, and when that was taken. */
  half_off_next?: boolean;
  half_off_at?: string | null;
  accent_color: string | null;
  logo_path: string | null;
  /**
   * The chapter's default chat background (#3973): a `CHAT_BACKGROUND_KEYS`
   * key from `@repo/validation`. A channel's own `background` overrides it.
   */
  chat_background?: string;
  /** In the `branding` bucket; set exactly when `chat_background` is `photo`. */
  chat_background_photo_path?: string | null;
  /** The chat line announcing that photo; a deleted line withdraws it. */
  chat_background_message_id?: string | null;
  /**
   * Whether the Holiday season (#6149) shows Holiday in place of a Plain
   * default, Dec 1 to 26 and on Hanukkah's dates (#6521). On until an
   * officer turns it off.
   */
  chat_background_holiday?: boolean;
  donation_url: string | null;
  created_at: string;
  updated_at: string;
  // Chunk 02 customization columns (jsonb / nullable). Optional here because
  // the base list/detail projections don't always select them; the onboarding
  // flow (Chunk 03) writes them at creation time.
  org_archetype?: string;
  enabled_modules?: Record<string, boolean>;
  vocabulary?: Record<string, unknown>;
  branding?: Record<string, unknown>;
  theme_palette?: Record<string, unknown>;
  // #1165: `CHAPTER_PALETTE_ENGINE_VERSION` of the engine that wrote
  // `theme_palette`. NULL (every row written before 20260923170000) or lower
  // than the running engine means stale;
  // `ScheduledJobsService.sweepStalePalettes` recomputes it. A version is
  // written only beside the palette, via `chapterPaletteColumns`; the config
  // PATCH also clears it to NULL in its branding write, which only re-queues
  // the row (chapter-config.service.ts).
  theme_palette_engine_version?: number | null;
  directory_id?: string | null;
  beta_config?: Record<string, unknown>;
  // FRA-17: Terms/Privacy acceptance captured at chapter creation
  // (spec/behavior/legal.md), stamped server-side from the session actor at
  // onboard time. Optional because narrower projections (e.g. ChapterGuard)
  // select only specific columns; the main repository read uses select('*'),
  // which does return these.
  legal_accepted_at?: string | null;
  legal_policy_version?: string | null;
  legal_accepted_by?: string | null;
  // #464: per-chapter opt-out for the pseudonymous analytics pipeline
  // (20260530180000, spec/behavior/data-retention.md). `not null default
  // false` in the database — optional here only because the narrower
  // projections don't select it, same as the columns above.
  analytics_opt_out?: boolean;
  // #8231: whether members may pick a nickname in this chapter. `not null
  // default true` in the database; off hides every nickname without clearing
  // it. Optional for the narrower projections, read as on when absent.
  nicknames_enabled?: boolean;
  // #7640: a made-up chapter that exists only for a machine (the deploy
  // walk). Left out of every cross-chapter list, count and sweep, never
  // billed, never in analytics (20261212010159_deploy_walk_chapter.sql).
  // `not null default false`; optional for the narrower projections.
  synthetic?: boolean;
  // #349: set by `RbacService.flagIfPresidentRemoved` when the member holding
  // the wildcard-carrying President role is removed or their account is
  // anonymized outside a voluntary `transfer_presidency`. Cleared atomically
  // by the `claim_presidency` RPC once an eligible officer claims the role
  // (spec/behavior/rbac.md § Presidency Transfer). `not null default false` in
  // the database — optional here for the same reason as the columns above.
  needs_president?: boolean;
  // #422: role new invites default to when the caller does not name one
  // (20260902170002). `null` means no default is configured, in which case
  // InviteService falls back to the seeded Member system role. Nullable in the
  // database with `on delete set null`, so deleting the role clears the
  // default rather than leaving it dangling — optional here for the same
  // projection reason as the columns above.
  default_invite_role_id?: string | null;
  /**
   * The channel the chapter's happy-birthday posts go to (#4959), or null for
   * none, the default. A deleted channel clears it (`on delete set null`).
   */
  birthday_channel_id?: string | null;
}

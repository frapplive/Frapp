import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  COUNCIL_TYPES,
  RECRUITMENT_MODELS,
  SUBSCRIPTION_STATUSES,
  TENANT_KINDS,
  type CouncilType,
  type RecruitmentModel,
  type SubscriptionStatus,
  type TenantKind,
} from '@repo/validation';
import type { ChapterMemberView } from '../../application/services/chapter-member-view';
import type { ChapterMembershipSummary } from '../../application/services/chapter.service';
import type { AssertNever } from './drift-guard';

/**
 * The response shape of `GET /v1/chapters/current` (#930).
 *
 * Before this existed the operation declared `content: never` in the generated
 * contract (`packages/api-sdk/src/types.ts`) — the route returned the whole
 * `chapters` row and the SDK typed it as nothing at all, which is the slice of
 * #1049 that applies to this endpoint. Declaring it does two jobs: clients get
 * a real type, and the fields a member may read become reviewable in the diff
 * instead of being an emergent property of `select('*')`.
 *
 * The runtime projection is `toChapterMemberView`; this class only describes
 * it. The two are pinned together by the compile-time guards at the bottom of
 * this file, so adding a column to one without the other does not compile.
 */
export class CurrentChapterResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  university: string;

  @ApiProperty({
    enum: SUBSCRIPTION_STATUSES,
    description:
      'Read by installed builds, which gate on it. See `chapter-member-view.ts`.',
  })
  subscription_status: SubscriptionStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Timestamp the chapter entered `past_due`, or null. Installed builds work out chat only from it; newer ones read `chat_only`.',
  })
  past_due_since: string | null;

  @ApiProperty({
    description:
      'Whether everything outside chat is read only, because the chapter is not paying (#8877). Worked out on the server; every client shows it and `ChapterGuard` holds it.',
  })
  chat_only: boolean;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The last day everything worked, for a chapter that is chat only (US Eastern). Null otherwise.',
  })
  chat_only_since: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day everything is back, for a chapter on its summer off (US Eastern). Null otherwise.',
  })
  chat_only_until: string | null;

  @ApiProperty({ type: String, nullable: true })
  accent_color: string | null;

  @ApiProperty({ type: String, nullable: true })
  logo_path: string | null;

  @ApiProperty({ type: String, nullable: true })
  donation_url: string | null;

  @ApiProperty()
  created_at: string;

  @ApiProperty()
  updated_at: string;

  @ApiPropertyOptional()
  org_archetype?: string;

  @ApiPropertyOptional({
    enum: TENANT_KINDS,
    description: 'The tenant kind: `council` draws the council shell (#5933).',
  })
  kind?: TenantKind;

  @ApiPropertyOptional({
    enum: COUNCIL_TYPES,
    nullable: true,
    description: "A council's type; null on a chapter (#5933).",
  })
  council_type?: CouncilType | null;

  @ApiPropertyOptional({
    enum: RECRUITMENT_MODELS,
    nullable: true,
    description:
      "A council's recruitment model; null on a chapter (#5933). The role screens hide recruitment keys under `none`.",
  })
  recruitment_model?: RecruitmentModel | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'boolean' },
  })
  enabled_modules?: Record<string, boolean>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  vocabulary?: Record<string, unknown>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  branding?: Record<string, unknown>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  theme_palette?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Per-chapter opt-out for the pseudonymous analytics pipeline. Mobile reads it off this payload.',
  })
  analytics_opt_out?: boolean;

  @ApiPropertyOptional({
    description:
      'Whether members may pick a nickname in this chapter (#8231). Profile shows the nickname box only while it is on.',
  })
  nicknames_enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'Set when the chapter has lost its President outside a voluntary transfer (spec/behavior/rbac.md § Presidency Transfer). Every member reads this, not just `roles:manage` holders — see `PresidencyClaimBanner`.',
  })
  needs_president?: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Signed URL for the chapter logo, or null when none is set or signing failed. Computed, not a column.',
  })
  logo_url: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The chapter's organization as the national directory names it (`chapter_directory.org_name`), or null for a chapter not created from the directory or when the lookup failed. Keys the organization's colors in the accent pickers, which the chapter's own name stops doing once it is renamed (#3372). Computed, not a column.",
  })
  org_name: string | null;
}

/**
 * The member-safe chapter projection without the computed `logo_url` and
 * `org_name`, as each
 * `GET /v1/chapters` entry embeds it.
 */
export class ChapterMemberViewDto extends OmitType(CurrentChapterResponseDto, [
  'logo_url',
  'org_name',
] as const) {}

/**
 * One entry of `GET /v1/chapters`: a membership of the caller's and its
 * tenant (#5918). Declared so the tenant fields clients read
 * (`slug`, `kind`, `school`) are in the contract, where `check:api-breaking`
 * can see a later change to them. Before it the route answered an untyped
 * body.
 */
export class ChapterMembershipSummaryDto {
  @ApiProperty({ format: 'uuid' })
  member_id: string;

  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty({ type: [String] })
  role_ids: string[];

  @ApiProperty()
  has_completed_onboarding: boolean;

  @ApiProperty({
    type: [String],
    description:
      'Module keys whose ops-setup nudge this member has dismissed in this chapter.',
  })
  dismissed_ops_nudges: string[];

  @ApiProperty({ type: ChapterMemberViewDto })
  chapter: ChapterMemberViewDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The tenant's current URL slug. No page address uses it yet.",
    example: 'fiji-rpi',
  })
  slug: string | null;

  @ApiProperty({ enum: TENANT_KINDS })
  kind: TenantKind;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The tenant's school. Always null until the school layer lands (#5835); declared now so clients are written against the final shape.",
  })
  school: null;
}

/** One Signet §8 text-contrast check that came back below the 4.5:1 AA floor. */
export class FailedContrastCheckDto {
  @ApiProperty({
    description:
      'The accent role that failed, e.g. `--signet-accent-text` or `--signet-accent-on-primary`.',
  })
  role: string;

  @ApiProperty({
    description:
      'What it was measured against — a hex background color, or another `--signet-*` role name.',
  })
  against: string;

  @ApiProperty({
    description: 'Measured contrast ratio. Below 4.5 to appear here.',
  })
  ratio: number;
}

/**
 * The response shape of `PATCH /v1/chapters/current` (#1183).
 *
 * Same member-safe projection as {@link CurrentChapterResponseDto} minus the
 * signed `logo_url` this route never computes, plus `failedContrastChecks` —
 * disclosure from the accent save this route triggers, not a `chapters`
 * column, so it sits outside `toChapterMemberView`'s allowlist rather than
 * being added to it.
 */
export class UpdateChapterResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  university: string;

  @ApiProperty({
    enum: SUBSCRIPTION_STATUSES,
    description:
      'Read by installed builds, which gate on it. See `chapter-member-view.ts`.',
  })
  subscription_status: SubscriptionStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Timestamp the chapter entered `past_due`, or null. Installed builds work out chat only from it; newer ones read `chat_only`.',
  })
  past_due_since: string | null;

  @ApiProperty({
    description:
      'Whether everything outside chat is read only, because the chapter is not paying (#8877). Worked out on the server; every client shows it and `ChapterGuard` holds it.',
  })
  chat_only: boolean;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The last day everything worked, for a chapter that is chat only (US Eastern). Null otherwise.',
  })
  chat_only_since: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day everything is back, for a chapter on its summer off (US Eastern). Null otherwise.',
  })
  chat_only_until: string | null;

  @ApiProperty({ type: String, nullable: true })
  accent_color: string | null;

  @ApiProperty({ type: String, nullable: true })
  logo_path: string | null;

  @ApiProperty({ type: String, nullable: true })
  donation_url: string | null;

  @ApiProperty()
  created_at: string;

  @ApiProperty()
  updated_at: string;

  @ApiPropertyOptional()
  org_archetype?: string;

  @ApiPropertyOptional({
    enum: TENANT_KINDS,
    description: 'The tenant kind: `council` draws the council shell (#5933).',
  })
  kind?: TenantKind;

  @ApiPropertyOptional({
    enum: COUNCIL_TYPES,
    nullable: true,
    description: "A council's type; null on a chapter (#5933).",
  })
  council_type?: CouncilType | null;

  @ApiPropertyOptional({
    enum: RECRUITMENT_MODELS,
    nullable: true,
    description:
      "A council's recruitment model; null on a chapter (#5933). The role screens hide recruitment keys under `none`.",
  })
  recruitment_model?: RecruitmentModel | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'boolean' },
  })
  enabled_modules?: Record<string, boolean>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  vocabulary?: Record<string, unknown>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  branding?: Record<string, unknown>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  theme_palette?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Per-chapter opt-out for the pseudonymous analytics pipeline. Mobile reads it off this payload.',
  })
  analytics_opt_out?: boolean;

  @ApiPropertyOptional({
    description:
      'Whether members may pick a nickname in this chapter (#8231). Profile shows the nickname box only while it is on.',
  })
  nicknames_enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'Set when the chapter has lost its President outside a voluntary transfer (spec/behavior/rbac.md § Presidency Transfer). Every member reads this, not just `roles:manage` holders — see `PresidencyClaimBanner`.',
  })
  needs_president?: boolean;

  @ApiProperty({
    type: [FailedContrastCheckDto],
    description:
      'Accent contrast checks (design system §8) below AA for this save’s generated accent. Empty in the normal case; the save still succeeds when non-empty — this is disclosure, never a rejection.',
  })
  failedContrastChecks: FailedContrastCheckDto[];
}

/**
 * Compile-time drift guards between these DTOs and the runtime allowlist.
 *
 * Each resolves to `never` while the two agree. If they diverge, the alias
 * stops satisfying `AssertNever`'s constraint and the build fails naming the field
 * — which is the point: a column added to the projection but not documented
 * (or vice versa) is exactly the silent drift this issue is about.
 */
/**
 * Allowlisted fields {@link CurrentChapterResponseDto} forgot to declare. Must be `never`.
 * @driftguard
 */
export type ChapterResponseDtoMissingFields = AssertNever<
  Exclude<keyof ChapterMemberView, keyof CurrentChapterResponseDto>
>;

/**
 * Fields {@link CurrentChapterResponseDto} declares that the projection does not emit. Must be `never`.
 * @driftguard
 */
export type ChapterResponseDtoExtraFields = AssertNever<
  Exclude<
    keyof CurrentChapterResponseDto,
    keyof ChapterMemberView | 'logo_url' | 'org_name'
  >
>;

/**
 * Allowlisted fields {@link UpdateChapterResponseDto} forgot to declare. Must be `never`.
 * @driftguard
 */
export type UpdateChapterResponseDtoMissingFields = AssertNever<
  Exclude<keyof ChapterMemberView, keyof UpdateChapterResponseDto>
>;

/**
 * Fields {@link UpdateChapterResponseDto} declares that the projection does not emit. Must be `never`.
 * @driftguard
 */
export type UpdateChapterResponseDtoExtraFields = AssertNever<
  Exclude<
    keyof UpdateChapterResponseDto,
    keyof ChapterMemberView | 'failedContrastChecks'
  >
>;

/**
 * Summary fields {@link ChapterMembershipSummaryDto} forgot to declare. Must be `never`.
 * @driftguard
 */
export type ChapterMembershipSummaryDtoMissingFields = AssertNever<
  Exclude<keyof ChapterMembershipSummary, keyof ChapterMembershipSummaryDto>
>;

/**
 * Fields {@link ChapterMembershipSummaryDto} declares that the service does not emit. Must be `never`.
 * @driftguard
 */
export type ChapterMembershipSummaryDtoExtraFields = AssertNever<
  Exclude<keyof ChapterMembershipSummaryDto, keyof ChapterMembershipSummary>
>;

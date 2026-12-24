import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BILLING_INTERVALS,
  BILLING_PLANS,
  BILLING_PORTAL_FLOWS,
  CHAPTER_BILLING_STARTS,
  FOUNDING_CHAPTER_COUNT,
  PLAN_CANCEL_COMMENT_MAX_LENGTH,
  PLAN_CANCEL_REASONS,
  PLAN_CREDIT_REASONS,
  PLAN_OFFERS,
  SUBSCRIPTION_STATUSES,
  SUMMER_OFF_STATES,
  type BillingInterval,
  type BillingPlan,
  type BillingPortalFlow,
  type ChapterBillingStart,
  type PlanCancelReason,
  type PlanCreditReason,
  type PlanOffer,
  type SubscriptionStatus,
  type SummerOffState,
} from '@repo/validation';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

export class CreateCheckoutDto {
  @ApiProperty({ description: 'Email for the checkout session' })
  @IsEmail()
  customer_email: string;

  @ApiProperty({ description: 'URL to redirect on successful payment' })
  @IsUrl({ require_tld: false })
  success_url: string;

  @ApiProperty({ description: 'URL to redirect on canceled payment' })
  @IsUrl({ require_tld: false })
  cancel_url: string;

  @ApiPropertyOptional({
    enum: BILLING_INTERVALS,
    default: 'month',
    description: 'Pay monthly or for the year.',
  })
  @IsOptional()
  @IsIn(BILLING_INTERVALS)
  interval?: BillingInterval;
}

export class CreatePortalDto {
  @ApiProperty({ description: 'URL to redirect when leaving the portal' })
  @IsUrl({ require_tld: false })
  return_url: string;

  @ApiPropertyOptional({
    enum: BILLING_PORTAL_FLOWS,
    description:
      'Open the portal on one task: the card, moving to the yearly plan, or canceling. Left out, it opens on its own page.',
  })
  @IsOptional()
  @IsIn(BILLING_PORTAL_FLOWS)
  flow?: BillingPortalFlow;

  @ApiPropertyOptional({
    description: 'Where Stripe sends receipts, kept only if it has no address.',
  })
  @IsOptional()
  @IsEmail()
  customer_email?: string;
}

export class SetBillingIntervalDto {
  @ApiProperty({
    enum: BILLING_INTERVALS,
    description: 'Pay monthly or for the year.',
  })
  @IsIn(BILLING_INTERVALS)
  interval: BillingInterval;
}

export class CancelPlanDto {
  @ApiPropertyOptional({
    enum: PLAN_CANCEL_REASONS,
    description: 'Why, if they said.',
  })
  @IsOptional()
  @IsIn(PLAN_CANCEL_REASONS)
  reason?: PlanCancelReason;

  @ApiPropertyOptional({
    maxLength: PLAN_CANCEL_COMMENT_MAX_LENGTH,
    description: "In their words. Frapp's team reads it.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(PLAN_CANCEL_COMMENT_MAX_LENGTH)
  comment?: string;
}

export class TakePlanOfferDto {
  @ApiProperty({
    enum: PLAN_OFFERS,
    description:
      'Half off the next month, offered while canceling, or the summer off, open on its own too.',
  })
  @IsIn(PLAN_OFFERS)
  offer: PlanOffer;

  @ApiPropertyOptional({
    description: 'Taken on the cancel screen in place of canceling.',
  })
  @IsOptional()
  @IsStrictBoolean()
  while_canceling?: boolean;

  @ApiPropertyOptional({
    enum: PLAN_CANCEL_REASONS,
    description: 'Why they were canceling, if they said.',
  })
  @IsOptional()
  @IsIn(PLAN_CANCEL_REASONS)
  reason?: PlanCancelReason;

  @ApiPropertyOptional({
    maxLength: PLAN_CANCEL_COMMENT_MAX_LENGTH,
    description: "In their words. Frapp's team reads it.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(PLAN_CANCEL_COMMENT_MAX_LENGTH)
  comment?: string;
}

export class EndSummerOffDto {
  @ApiPropertyOptional({
    description:
      'Agrees to pay for a month today, which coming back during the summer off needs.',
  })
  @IsOptional()
  @IsStrictBoolean()
  pay_today?: boolean;
}

export class SummerOffDto {
  @ApiProperty({
    enum: SUMMER_OFF_STATES,
    description:
      'Whether the chapter can take one now, took one that has not begun, or is on it.',
  })
  state: SummerOffState;

  @ApiProperty({
    format: 'date',
    description: 'Its first day, chat only and not paid for (US Eastern).',
  })
  from: string;

  @ApiProperty({
    format: 'date',
    description: 'The day everything is back.',
  })
  back_on: string;

  @ApiProperty({
    description:
      'Whether free months follow it, so coming back early charges nothing.',
  })
  free_after: boolean;
}

export class BroughtChapterDto {
  @ApiProperty({ format: 'uuid' })
  chapter_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'Whether it is up and running.' })
  up_and_running: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'The free months this chapter got for it, if any.',
  })
  months: number | null;
}

export class PlanCreditDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: PLAN_CREDIT_REASONS,
    description:
      'Whether this chapter brought the other in, or was brought in.',
  })
  reason: PlanCreditReason;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The other chapter's name.",
  })
  chapter: string | null;

  @ApiProperty()
  months: number;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      "The plan's last day once they were added (US Eastern). Null until they are.",
  })
  active_through: string | null;
}

/** `GET /v1/billing/free-months`, for `billing:view`. */
export class FreeMonthsDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The link this chapter shares.',
  })
  link: string | null;

  @ApiProperty({ type: [BroughtChapterDto] })
  brought: BroughtChapterDto[];

  @ApiProperty({ type: [PlanCreditDto] })
  credits: PlanCreditDto[];
}

/** `GET /v1/billing/status`: what the chapter's plan is, for `billing:view`. */
export class BillingContactDto {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: "The role's name in this chapter." })
  role: string;
}

export class ChapterBillingStatusDto {
  @ApiProperty({ enum: SUBSCRIPTION_STATUSES })
  subscription_status: SubscriptionStatus;

  @ApiProperty({ type: String, nullable: true })
  stripe_customer_id: string | null;

  @ApiProperty({ type: String, nullable: true })
  subscription_id: string | null;

  @ApiProperty({
    enum: CHAPTER_BILLING_STARTS,
    nullable: true,
    description:
      'The terms the chapter started on: one of the first chapters, a later one, or never charged.',
  })
  billing_start: ChapterBillingStart | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: `Which founding chapter this is, 1 to ${FOUNDING_CHAPTER_COUNT}. Null on every other chapter.`,
  })
  founding_number: number | null;

  @ApiProperty({
    enum: Object.keys(BILLING_PLANS),
    description: 'Which plan the chapter or council is on, and so its price.',
  })
  plan: BillingPlan;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The last day the chapter is active before its subscription renews or ends (US Eastern). Null when it is never charged.',
  })
  active_through: string | null;

  @ApiProperty({
    enum: BILLING_INTERVALS,
    nullable: true,
    description:
      'How often the chapter pays, or will. Null until it has a subscription.',
  })
  billing_interval: BillingInterval | null;

  @ApiProperty({ description: 'Whether Stripe has a card to charge.' })
  card_on_file: boolean;

  @ApiProperty({
    description:
      'Whether the chapter is still on the days it started with, or paused at their end with no card.',
  })
  first_charge_pending: boolean;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day of the next charge (US Eastern). Null with no plan, or one that was canceled.',
  })
  next_charge_on: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The last day of a plan that was canceled (US Eastern). Null while it renews.',
  })
  ends_on: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day an unpaid chapter goes chat only (US Eastern). Null while it owes nothing.',
  })
  works_until: string | null;

  @ApiProperty({ description: 'Whether the next charge is half price.' })
  half_off_next: boolean;

  @ApiProperty({
    type: SummerOffDto,
    nullable: true,
    description:
      'The summer off a monthly chapter took, or can take now. Null otherwise.',
  })
  summer_off: SummerOffDto | null;

  @ApiProperty({
    enum: PLAN_OFFERS,
    nullable: true,
    description: 'What the cancel screen offers instead, if anything.',
  })
  offer: PlanOffer | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The last day of the plan if it were canceled now (US Eastern). Null when it would end at once.',
  })
  cancel_ends_on: string | null;

  @ApiProperty({
    type: BillingContactDto,
    nullable: true,
    description:
      'Who hears about the plan first: the treasurer, or the president while the chapter has none.',
  })
  contact: BillingContactDto | null;
}

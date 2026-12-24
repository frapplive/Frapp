import { IsEmail, IsIn, IsOptional, IsUrl } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BILLING_INTERVALS,
  BILLING_PORTAL_FLOWS,
  CHAPTER_BILLING_STARTS,
  FOUNDING_CHAPTER_COUNT,
  SUBSCRIPTION_STATUSES,
  type BillingInterval,
  type BillingPortalFlow,
  type ChapterBillingStart,
  type SubscriptionStatus,
} from '@repo/validation';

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

  @ApiProperty({
    type: BillingContactDto,
    nullable: true,
    description:
      'Who hears about the plan first: the treasurer, or the president while the chapter has none.',
  })
  contact: BillingContactDto | null;
}

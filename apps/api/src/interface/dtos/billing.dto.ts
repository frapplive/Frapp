import { IsEmail, IsUrl } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import {
  CHAPTER_BILLING_STARTS,
  FOUNDING_CHAPTER_COUNT,
  SUBSCRIPTION_STATUSES,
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
}

export class CreatePortalDto {
  @ApiProperty({ description: 'URL to redirect when leaving the portal' })
  @IsUrl({ require_tld: false })
  return_url: string;
}

/** `GET /v1/billing/status`: what the chapter's plan is, for `billing:view`. */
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
}

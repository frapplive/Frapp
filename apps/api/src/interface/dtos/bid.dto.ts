import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { RUSH_BID_DECLINE_NOTE_MAX } from '@repo/validation';
import type {
  BidClass,
  BidNight,
  BidPreview,
  BidStatus,
  MyBid,
} from '../../application/services/bid.service';
import { HouseClassDto } from './house.dto';
import { InviteHouseDto, InviteSharerDto } from './invite.dto';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

const TOKEN_DESCRIPTION =
  'The token from the bid link’s fragment (`/bid#<token>`). In the body, never a URL.';

/** `POST /v1/bids/preview`. */
export class BidTokenDto {
  @ApiProperty({ description: TOKEN_DESCRIPTION })
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token: string;
}

/** `POST /v1/bids/accept`: the bid by its link's token, or by its id. */
export class AcceptBidDto {
  @ApiPropertyOptional({ description: TOKEN_DESCRIPTION })
  @ValidateIf((dto: AcceptBidDto) => dto.token !== undefined || !dto.bid_id)
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The bid’s id from `GET /v1/bids/mine`, in place of a token. Answered only for the caller’s own bids.',
  })
  @IsOptional()
  @IsUUID()
  bid_id?: string;

  @ApiPropertyOptional({
    description:
      'True when the prospect agreed to the current Terms of Service and Privacy Policy (the bid page’s Terms line). Needed only if they have not accepted the current version; without it the yes stands and joining answers `legal.acceptance_required`.',
  })
  @IsOptional()
  @IsStrictBoolean()
  accept_terms?: boolean;
}

/** `POST /v1/bids/decline`: the link's token is the inbox credential. */
export class DeclineBidDto {
  @ApiProperty({ description: TOKEN_DESCRIPTION })
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_BID_DECLINE_NOTE_MAX,
    description:
      'A note for the chapter, read only by whoever manages recruitment.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(RUSH_BID_DECLINE_NOTE_MAX)
  note?: string | null;
}

/** `POST /v1/bids/mine/decline`: one of the caller's own bids, by id. */
export class DeclineMyBidDto {
  @ApiProperty({ format: 'uuid', description: 'From `GET /v1/bids/mine`.' })
  @IsUUID()
  bid_id: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RUSH_BID_DECLINE_NOTE_MAX,
    description:
      'A note for the chapter, read only by whoever manages recruitment.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(RUSH_BID_DECLINE_NOTE_MAX)
  note?: string | null;
}

export class BidChapterDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  accent_color: string | null;
}

export class BidClassDto extends HouseClassDto implements BidClass {}

const BID_STATUSES: BidStatus[] = [
  'open',
  'accepted',
  'declined',
  'expired',
  'rescinded',
];

export class BidPreviewDto implements BidPreview {
  @ApiProperty({
    enum: BID_STATUSES,
    description:
      '`open`: it takes an answer. An extended bid past its day reads `expired`.',
  })
  status: BidStatus;

  @ApiProperty({ type: BidChapterDto })
  chapter: BidChapterDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The prospect’s preferred, else first, name. Nothing more.',
  })
  first_name: string | null;

  @ApiProperty({
    type: BidClassDto,
    nullable: true,
    description: 'The class the bid saves a room in.',
  })
  class: BidClassDto | null;

  @ApiProperty({
    description:
      'The class’s bids accepted, only while the bid is `open`; 0 once it is accepted or closed.',
  })
  class_yes: number;

  @ApiProperty({
    description:
      'The class’s bids still out and open, only while the bid is `open`; 0 otherwise.',
  })
  class_out: number;

  @ApiProperty({
    type: InviteHouseDto,
    nullable: true,
    description:
      'The house with no names (the invite card’s), only while the bid is `open`; null otherwise or when it could not be read. An accepted bid’s page draws the house from `GET /v1/house` once its member is signed in.',
  })
  house: InviteHouseDto | null;

  @ApiProperty({
    type: InviteSharerDto,
    nullable: true,
    description:
      'Who extended it: first name, last initial, office; their face only while the bid is `open`.',
  })
  extended_by: InviteSharerDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The rush email to sign in with, masked ("l•••@state.edu"); null when the bid has none.',
  })
  masked_email: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expires_at: string | null;
}

export class MyBidDto extends BidPreviewDto implements MyBid {
  @ApiProperty({
    format: 'uuid',
    description: 'Send as `bid_id` to accept or decline.',
  })
  bid_id: string;
}

export class BidPrefillDto {
  @ApiProperty({ type: String, nullable: true })
  first_name: string | null;

  @ApiProperty({ type: String, nullable: true })
  last_name: string | null;
}

/**
 * `POST /v1/bids/accept`'s answer. One shape with `status` deciding which
 * fields are set, since OpenAPI unions read poorly in both clients:
 *
 * - `joined`: `chapter_id`, `member_id`, `class`, `class_yes`, `class_size`,
 *   `class_channel_id`, `prefill`. A retry or a second tap answers it again.
 * - `wrong_account`: `masked_email`. Nothing changed.
 * - `closed`: `reason`. Nothing changed.
 */
export class BidAcceptResultDto {
  @ApiProperty({ enum: ['joined', 'wrong_account', 'closed'] })
  status: 'joined' | 'wrong_account' | 'closed';

  @ApiPropertyOptional({ format: 'uuid' })
  chapter_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  member_id?: string;

  @ApiPropertyOptional({ type: BidClassDto, nullable: true })
  class?: BidClassDto | null;

  @ApiPropertyOptional({ description: 'The class’s bids accepted.' })
  class_yes?: number;

  @ApiPropertyOptional({
    description: 'The class’s bids in play: accepted, and still out.',
  })
  class_size?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'On `joined`: the class’s own channel, where the welcome ends; null when none was made.',
  })
  class_channel_id?: string | null;

  @ApiPropertyOptional({
    type: BidPrefillDto,
    description: 'For the name step, from the prospect’s interest form.',
  })
  prefill?: BidPrefillDto;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'On `wrong_account`: the rush email to sign in with, masked.',
  })
  masked_email?: string | null;

  @ApiPropertyOptional({ enum: ['expired', 'declined', 'rescinded'] })
  reason?: 'expired' | 'declined' | 'rescinded';
}

/** `POST /v1/bids/decline` and `/v1/bids/mine/decline`. */
export class BidDeclineResultDto {
  @ApiProperty({ enum: ['declined', 'wrong_account', 'closed'] })
  status: 'declined' | 'wrong_account' | 'closed';

  @ApiPropertyOptional({ type: String, nullable: true })
  masked_email?: string | null;

  @ApiPropertyOptional({ enum: ['expired', 'declined', 'rescinded'] })
  reason?: 'expired' | 'declined' | 'rescinded';
}

/** `GET /v1/rush/bid-night`: counts only, never names. */
export class BidNightDto implements BidNight {
  @ApiProperty({ type: BidClassDto, nullable: true })
  class: BidClassDto | null;

  @ApiProperty({ description: 'The class’s bids accepted.' })
  yes: number;

  @ApiProperty({ description: 'The class’s bids still out and open.' })
  out: number;

  @ApiProperty({ description: 'The class’s bids that expired.' })
  expired: number;

  @ApiProperty({ type: InviteHouseDto, nullable: true })
  house: InviteHouseDto | null;

  @ApiProperty({
    description:
      '`<app origin>/bid`: the link with no token to project. A prospect who opens it signed in sees their own open bids (`GET /v1/bids/mine`).',
  })
  bid_url: string;
}

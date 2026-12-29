import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AI_APP_KEYS,
  AI_CONNECT_STATUSES,
  type AiApp,
  type AiConnectStatus,
} from '@repo/validation';
import { Equals, IsOptional, IsUUID } from 'class-validator';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

/** An app asking to connect, as its page opens (#8039). */
export class AiConnectRequestDto {
  @ApiProperty({
    enum: AI_CONNECT_STATUSES,
    description:
      '`ask`: waiting for this member. `not_allowed`: Frapp does not connect this app, or no role of theirs lets them. `unknown_app`: an app Frapp does not connect. `answered`: already connected, go to `redirect_url`.',
  })
  status: AiConnectStatus;

  @ApiProperty({
    enum: AI_APP_KEYS,
    nullable: true,
    description: 'Told by where the app sends members back to, not its name.',
  })
  app: AiApp | null;

  @ApiProperty({ type: String, nullable: true })
  redirect_url: string | null;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'The chapters the caller may connect it to.',
  })
  chapter_ids: string[];

  @ApiProperty({
    description:
      'True while the caller has not agreed to the current Terms of Service and Privacy Policy: connecting agrees to them (`accept_terms_privacy`), under the page’s one-line notice.',
  })
  terms_due: boolean;
}

/** One AI app the caller connected to the open chapter (#9371). */
export class ConnectedAiAppDto {
  @ApiProperty({ enum: AI_APP_KEYS })
  app: AiApp;

  @ApiProperty({ format: 'date-time' })
  connected_at: string;
}

export class ConnectedAiAppsDto {
  @ApiProperty({ description: 'What a member gives an app to connect it.' })
  address: string;

  @ApiProperty({ type: [ConnectedAiAppDto] })
  apps: ConnectedAiAppDto[];
}

export class ApproveAiConnectDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The chapter the app may read, one the caller is in.',
  })
  @IsUUID()
  chapter_id: string;

  @ApiPropertyOptional({
    description:
      'True when the caller agreed to the current Terms of Service and Privacy Policy. Needed while `terms_due`.',
  })
  @IsOptional()
  @IsStrictBoolean()
  @Equals(true, {
    message: 'Terms of Service and Privacy Policy must be accepted',
  })
  accept_terms_privacy?: boolean;
}

export class AiConnectAnswerDto {
  @ApiProperty({ description: 'Where the member goes now: back to the app.' })
  redirect_url: string;
}

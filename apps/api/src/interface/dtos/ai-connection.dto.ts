import { ApiProperty } from '@nestjs/swagger';
import {
  AI_APP_KEYS,
  AI_CONNECT_STATUSES,
  type AiApp,
  type AiConnectStatus,
} from '@repo/validation';
import { IsUUID } from 'class-validator';

/** An app asking to connect, as its page opens (#8039). */
export class AiConnectRequestDto {
  @ApiProperty({
    enum: AI_CONNECT_STATUSES,
    description:
      '`ask`: waiting for this member. `not_allowed`: their account cannot connect one. `unknown_app`: an app Frapp does not connect. `answered`: already connected, go to `redirect_url`.',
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
}

export class ApproveAiConnectDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The chapter the app may read, one the caller is in.',
  })
  @IsUUID()
  chapter_id: string;
}

export class AiConnectAnswerDto {
  @ApiProperty({ description: 'Where the member goes now: back to the app.' })
  redirect_url: string;
}

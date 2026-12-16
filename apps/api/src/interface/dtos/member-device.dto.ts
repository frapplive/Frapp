import { ApiProperty } from '@nestjs/swagger';

/** One signed-in device (#6564). */
export class MemberDeviceDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The Auth session this device is signed in with: what `DELETE /v1/users/me/devices/{sessionId}` takes.',
  })
  session_id: string;

  @ApiProperty({
    enum: ['web', 'mobile', 'desktop'],
    nullable: true,
    description:
      'Which app: the web dashboard, the phone app or the desktop app. Null for a session the API has not seen since signed-in devices began (#6564).',
  })
  app: 'web' | 'mobile' | 'desktop' | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '`ios` / `android` for the phone app, `mac` / `windows` / `linux` for the desktop app, null for the web and unknown sessions.',
  })
  platform: string | null;

  @ApiProperty({
    description:
      'What to call it, never empty: the phone\'s model ("iPhone 17"), "Frapp desktop on Mac", the browser and system ("Chrome on Windows"), or "Unknown device". Never a location or an address.',
    example: 'iPhone 17',
  })
  label: string;

  @ApiProperty({
    description:
      'True for the device making this request. It is listed first and cannot be signed out from the list.',
  })
  current: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When this session signed in.',
  })
  signed_in_at: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When it was last used: the API\'s last request from it, or Auth\'s last refresh, whichever is later. Moves at most every few minutes.',
  })
  last_seen_at: string | null;
}

export class MemberDevicesDto {
  @ApiProperty({
    type: [MemberDeviceDto],
    description: 'The device asking first, then most recently used first.',
  })
  devices: MemberDeviceDto[];
}

export class SignedOutDevicesDto {
  @ApiProperty({ description: 'How many devices were signed out.' })
  signed_out: number;
}

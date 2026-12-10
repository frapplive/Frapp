import { ApiProperty } from '@nestjs/swagger';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

/**
 * The caller's new Frapp preview switch (#6443). `allowed` is true for every
 * account since 2026-12-10; the clients draw no switch when it is false.
 */
export class NewFrappPreviewDto {
  @ApiProperty({
    description:
      'Whether the caller sees the "New Frapp" switch. True for every signed-in account since 2026-12-10.',
  })
  allowed: boolean;

  @ApiProperty({
    description: 'Whether the switch is on, so the caller sees the new app.',
  })
  on: boolean;
}

export class SetNewFrappPreviewDto {
  @ApiProperty({
    description: 'Turn the new app on (true) or off (false).',
  })
  @IsStrictBoolean()
  on: boolean;
}

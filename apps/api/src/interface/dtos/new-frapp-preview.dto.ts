import { ApiProperty } from '@nestjs/swagger';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';

/**
 * The caller's new Frapp preview switch (#6443). `allowed: false` means the
 * account isn't on the allowlist: the clients draw no switch at all.
 */
export class NewFrappPreviewDto {
  @ApiProperty({
    description:
      'Whether the caller is on the preview allowlist and so sees the "New Frapp" switch. False for every account not added by hand on staging.',
  })
  allowed: boolean;

  @ApiProperty({
    description:
      'Whether the switch is on, so the caller sees the new app. Always false when `allowed` is false.',
  })
  on: boolean;
}

export class SetNewFrappPreviewDto {
  @ApiProperty({
    description:
      'Turn the new app on (true) or off (false). Only an account on the preview allowlist can turn it on.',
  })
  @IsStrictBoolean()
  on: boolean;
}

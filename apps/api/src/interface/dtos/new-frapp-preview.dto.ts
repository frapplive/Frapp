import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, ValidateIf } from 'class-validator';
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

  @ApiProperty({
    description:
      "Whether the caller has closed the new Frapp's first-time notice (#6484). The new app shows it once per account, on arrival while `on` is true and this is false.",
  })
  notice_seen: boolean;
}

/**
 * A write to the switch: `on`, `notice_seen`, or both. `on` is required
 * unless `notice_seen` is sent, so an empty body is still refused.
 */
export class SetNewFrappPreviewDto {
  @ApiPropertyOptional({
    description:
      'Turn the new app on (true) or off (false). Required unless `notice_seen` is sent.',
  })
  // Checked whenever it is sent, and required when `notice_seen` isn't.
  @ValidateIf(
    (dto: SetNewFrappPreviewDto) =>
      dto.on !== undefined || dto.notice_seen === undefined,
  )
  @IsStrictBoolean()
  on?: boolean;

  @ApiPropertyOptional({
    description:
      'Record that the caller closed the first-time notice. Only `true`: a seen notice is never unseen. Never changes `on`.',
    enum: [true],
  })
  // Not `@IsOptional()`, which would let a null through as if absent.
  @ValidateIf((dto: SetNewFrappPreviewDto) => dto.notice_seen !== undefined)
  @IsStrictBoolean()
  @Equals(true)
  notice_seen?: true;
}

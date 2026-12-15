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
    description:
      'The preview switch as phone builds from before #8023 read it: true only once the caller turned it on. Newer clients read `new_look`.',
  })
  on: boolean;

  @ApiProperty({
    description:
      "Whether the caller has closed the new Frapp's first-time notice (#6484). The new app shows it once per account, on arrival while `on` is true and this is false.",
  })
  notice_seen: boolean;

  @ApiProperty({
    description:
      "Whether the caller sees the new look (#8023): their pick, or true when they haven't picked. Every press of the switch sets it with `on`.",
  })
  new_look: boolean;

  @ApiProperty({
    description:
      'Whether the caller has closed the one-time notice that Frapp has a new look (#8023). The clients show it once per account, while `new_look` is true and this is false.',
  })
  announcement_seen: boolean;
}

/**
 * A write to the switch: `on`, `notice_seen`, `announcement_seen`, or any of
 * them together. `on` is required unless one of the other two is sent, so an
 * empty body is still refused.
 */
export class SetNewFrappPreviewDto {
  @ApiPropertyOptional({
    description:
      'Pick the new look (true) or the previous one (false). Sets both `on` and `new_look`. Required unless `notice_seen` or `announcement_seen` is sent.',
  })
  // Checked whenever it is sent, and required when neither mark is.
  @ValidateIf(
    (dto: SetNewFrappPreviewDto) =>
      dto.on !== undefined ||
      (dto.notice_seen === undefined && dto.announcement_seen === undefined),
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

  @ApiPropertyOptional({
    description:
      'Record that the caller closed the one-time "new look" notice (#8023). Only `true`: a seen notice is never unseen. Never changes the look.',
    enum: [true],
  })
  @ValidateIf(
    (dto: SetNewFrappPreviewDto) => dto.announcement_seen !== undefined,
  )
  @IsStrictBoolean()
  @Equals(true)
  announcement_seen?: true;
}

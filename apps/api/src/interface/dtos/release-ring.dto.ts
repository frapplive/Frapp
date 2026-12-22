import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import type { ReleaseRing } from '#domain/entities/release-ring.entity';

/** The release ring the caller is on (#7336). */
export class ReleaseRingDto {
  @ApiProperty({
    enum: ['beta', 'stable'],
    description:
      'Which build of the apps the caller gets: `beta` is the newest one, `stable` the last one released to everyone.',
  })
  ring: ReleaseRing;
}

/** `PUT /v1/members/{id}/release-ring`: the build an officer gives a member. */
export class SetReleaseRingDto {
  @ApiProperty({ enum: ['beta', 'stable'] })
  @IsIn(['beta', 'stable'])
  ring: ReleaseRing;
}

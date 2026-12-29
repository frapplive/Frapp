import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsUUID } from 'class-validator';
import {
  COUNCIL_JOB_ROLES_MAX,
  COUNCIL_JOB_STATES,
  COUNCIL_JOBS,
  OFFICER_EMAIL_STATES,
  type CouncilJob,
  type CouncilJobState,
  type OfficerEmailState,
} from '@repo/validation';
import type {
  ChapterCouncilMatchesView,
  CouncilChapterOfficersView,
  CouncilOfficerView,
  MyCouncilEmailView,
} from '../../application/services/council-officer.service';
import { IsStrictBoolean } from '../decorators/is-strict-boolean.decorator';
import { CouncilEventTenantDto } from './council-event.dto';

const STATE_DESCRIPTION =
  '`matched`: the chapter picked the roles. `own`: they filled themselves in. `none`: the chapter has nobody for it. `open`: not answered.';

export class CouncilOfficerDto implements CouncilOfficerView {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: "The chapter's own name for their role." })
  title: string;

  @ApiProperty({ type: String, nullable: true })
  email: string | null;

  @ApiProperty({
    enum: OFFICER_EMAIL_STATES,
    description:
      'Why `email` is null: `hidden` by Apple, `missing`, or `off` when they keep it back.',
  })
  email_state: OfficerEmailState;
}

export class CouncilOfficerJobDto {
  @ApiProperty({ enum: COUNCIL_JOBS })
  job: string;

  @ApiProperty({ enum: COUNCIL_JOB_STATES, description: STATE_DESCRIPTION })
  state: CouncilJobState;

  @ApiProperty({ type: [CouncilOfficerDto] })
  people: CouncilOfficerDto[];
}

export class CouncilChapterOfficersDto implements CouncilChapterOfficersView {
  @ApiProperty({ type: CouncilEventTenantDto })
  chapter: CouncilEventTenantDto;

  @ApiProperty({ type: [CouncilOfficerJobDto] })
  jobs: CouncilOfficerJobDto[];
}

export class JoinedCouncilDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;
}

export class ChapterCouncilJobDto {
  @ApiProperty({ enum: COUNCIL_JOBS })
  job: string;

  @ApiProperty({ enum: COUNCIL_JOB_STATES, description: STATE_DESCRIPTION })
  state: CouncilJobState;

  @ApiProperty({ type: [String], format: 'uuid' })
  role_ids: string[];
}

export class ChapterCouncilJobRoleDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: [String], description: 'Who holds it.' })
  people: string[];
}

export class ChapterSchoolDto {
  @ApiProperty()
  name: string;
}

export class ChapterCouncilMatchesDto implements ChapterCouncilMatchesView {
  @ApiProperty({
    type: [JoinedCouncilDto],
    description: 'The approved councils the chapter is in.',
  })
  councils: JoinedCouncilDto[];

  @ApiProperty({
    type: ChapterSchoolDto,
    nullable: true,
    description:
      'The school whose other chapters go by these answers too. Null when the chapter is linked to none.',
  })
  school: ChapterSchoolDto | null;

  @ApiProperty({ type: [ChapterCouncilJobDto] })
  jobs: ChapterCouncilJobDto[];

  @ApiProperty({
    type: [ChapterCouncilJobRoleDto],
    description: 'The roles a job can be matched to.',
  })
  roles: ChapterCouncilJobRoleDto[];
}

export class MatchCouncilJobDto {
  @ApiProperty({ enum: COUNCIL_JOBS })
  @IsIn(COUNCIL_JOBS)
  job: CouncilJob;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: COUNCIL_JOB_ROLES_MAX,
    description: 'Empty, with `none` false, takes the answer back.',
  })
  @IsArray()
  @ArrayMaxSize(COUNCIL_JOB_ROLES_MAX)
  @IsUUID(undefined, { each: true })
  role_ids: string[];

  @ApiProperty({ description: 'The chapter has nobody for it.' })
  @IsStrictBoolean()
  none: boolean;
}

export class MyCouncilEmailDto implements MyCouncilEmailView {
  @ApiProperty({
    type: [JoinedCouncilDto],
    description:
      'The councils that see the caller as one of the chapter’s officers.',
  })
  councils: JoinedCouncilDto[];

  @ApiProperty()
  shared: boolean;
}

export class ShareMyCouncilEmailDto {
  @ApiProperty()
  @IsStrictBoolean()
  shared: boolean;
}
